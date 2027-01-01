"""Step 5. Hair: under-cap, combed-back cards with a centre parting, baby hairs, and a real three-strand braid with tie and tuft. Writes S/hair.pkl and the strand atlas S/tex/hair_{col,nrm,orm}.png.
Atlas (v down): columns 0..5 card strips (root at the top), column 6 dense strip used by the cap, column 7 dense strip for the braid (tiles in v)."""
import sys, pickle; from geo import *; from PIL import Image; from scipy.ndimage import gaussian_filter, gaussian_filter1d, grey_opening
B = Body(); J = B.J; IX = B.rig.ix; nJ = len(B.rig.names); rng = np.random.default_rng(11); NS = 8
C = np.array([0, -.052, 1.585]); HEAD = np.zeros(nJ); HEAD[IX['DEF-head']] = 1
class Skull: # radius by direction, ears removed
    def __init__(s, na=180, ne=90):
        s.na, s.ne = na, ne; a = np.arange(na) * 2 * np.pi / na; e = np.linspace(-np.pi / 2, np.pi / 2, ne); A, E = np.meshgrid(a, e); D = np.stack([np.cos(E) * np.sin(A), -np.cos(E) * np.cos(A), np.sin(E)], -1); t, k, _ = B.sc.ray((C + D * .25).reshape(-1, 3), -D.reshape(-1, 3), 0, .25); R = np.where(k >= 0, .25 - t, .09).reshape(ne, na); R = np.tile(R, 3); R = grey_opening(R, (15, 17)); R = gaussian_filter(R, (1.5, 1.5)); s.R = R[:, na:2 * na]
    def r(s, d): d = nz(d); a = (np.arctan2(d[..., 0], -d[..., 1]) / (2 * np.pi)) % 1 * s.na; e = (np.arcsin(np.clip(d[..., 2], -1, 1)) / np.pi + .5) * (s.ne - 1); i = a.astype(int) % s.na; j = np.clip(e.astype(int), 0, s.ne - 2); u, v = a - np.floor(a), e - j; k = (i + 1) % s.na; R = s.R; return (R[j, i] * (1 - u) + R[j, k] * u) * (1 - v) + (R[j + 1, i] * (1 - u) + R[j + 1, k] * u) * v
SK = Skull()
HL = np.array([(0, 1.6465), (18, 1.6465), (34, 1.642), (48, 1.630), (58, 1.612), (66, 1.594), (73, 1.583), (82, 1.590), (95, 1.606), (108, 1.604), (122, 1.580), (136, 1.545), (152, 1.515), (168, 1.500), (180, 1.497)])
def hz(ph): return np.interp(np.degrees(np.abs((ph + np.pi) % (2 * np.pi) - np.pi)), HL[:, 0], gaussian_filter1d(HL[:, 1], .3))
def az(P): return np.arctan2(P[..., 0], -(P[..., 1] - C[1]))
def on(ph, z): # surface point at azimuth and height
    lo, hi = np.full(np.shape(ph), -1.2), np.full(np.shape(ph), np.pi / 2)
    for _ in range(30):
        m = (lo + hi) / 2; d = np.stack([np.cos(m) * np.sin(ph), -np.cos(m) * np.cos(ph), np.sin(m)], -1); zz = C[2] + SK.r(d) * np.sin(m); lo = np.where(zz < z, m, lo); hi = np.where(zz < z, hi, m)
    return d
GA = np.array([0, .046, 1.500]); gd = nz(GA - C)
def path(d0, n, off0, off1, lift=.0, end=1.): # combed path over the skull to the gather point
    sx = np.sign(d0[0]) if abs(d0[0]) > 1e-3 else rng.choice([-1, 1]); top = max(0, d0[2]); bk = sstep(.05, .75, d0[1]); sd_ = (.62 + .25 * top) * (1 - .88 * bk); m = nz(nz(d0 + gd + np.array([0, .25, .02]) * (1 + bk)) * (1 - .55 * top * (1 - bk)) + np.array([sx * sd_, .28, .10 + .16 * top]) * (.50 + .5 * top) * (1 - .6 * bk)); t = np.linspace(0, end, n)[:, None]; D = nz(d0 * (1 - t) ** 2 + m * 2 * t * (1 - t) + gd * t ** 2); off = off0 + (off1 - off0) * sstep(0, .22, t[:, 0]) + lift * np.sin(np.pi * t[:, 0]); X = C + D * (SK.r(D) + off)[:, None]; g = sstep(.66, .97, t[:, 0])[:, None]; tgt = GA + np.array([0, .004, -.004]) + (X - GA) * np.array([.16, .10, .12]); return X * (1 - g) + tgt * g, D
parts = []; QV, QF, QU, QN, QK = [], [], [], [], []; o = 0
def card(X, D, w, col, v0=0., v1=1., shade=1., seg=2, curl=.25, flip=None):
    """strip of cloth-like hair along X facing D"""
    global o; n = len(X); T = nz(np.gradient(X, axis=0)); N = nz(D - T * (D * T).sum(1)[:, None]); S_ = np.cross(T, N); s = np.linspace(-.5, .5, seg + 1); w = np.broadcast_to(w, n); P = X[:, None] + S_[:, None] * (s[None, :, None] * w[:, None, None]) - N[:, None] * (curl * 4 * s[None, :, None] ** 2 * w[:, None, None] * .5); f = gridF(n, seg + 1); u = (s + .5); u = 1 - u if (rng.random() < .5 if flip is None else flip) else u; u = (col + .03 + .94 * u) / NS; v = v0 + (v1 - v0) * np.r_[0, np.cumsum(np.linalg.norm(np.diff(X, axis=0), axis=1))] / max(1e-6, np.linalg.norm(np.diff(X, axis=0), axis=1).sum()); QV.append(P.reshape(-1, 3)); QF.append(f + o); o += n * (seg + 1); QU.append(np.stack(np.broadcast_arrays(u[None], v[:, None]), -1).reshape(-1, 2)); NN = nz(N[:, None] + S_[:, None] * (s[None, :, None] * .9)); QN.append(NN.reshape(-1, 3)); k = np.broadcast_to(np.asarray(shade, 'f8'), n); QK.append(np.repeat(k, seg + 1))
def wind(V, F, N): a = V[F]; g = np.cross(a[:, 2] - a[:, 0], a[:, 3] - a[:, 1]); k = (g * N[F].mean(1)).sum(1) < 0; print('rewound', k.sum(), 'of', len(F)); F = F.copy(); F[k] = F[k][:, ::-1]; return F
def build():
    global o
    ph = np.radians; tot = 0
    def many(pts, w, off, cols, sh, n=11, lift=0., v1=1.):
        for d0 in pts: X, D = path(d0, n, off[0], off[1] * rng.uniform(.85, 1.15), lift * rng.uniform(.5, 1.3)); W = w * rng.uniform(.85, 1.15) * (1 - .58 * sstep(.45, 1., np.linspace(0, 1, n))) * (.72 + .28 * sstep(0, .15, np.linspace(0, 1, n))); card(X, D, W, rng.choice(cols), .0, v1, sh * rng.uniform(.92, 1.08))
    # layers from the scalp outwards: dark fill, body, then the top rows that start at hairline and parting
    for z0, w_, k in ((1.685, 7, 0), (1.672, 9, 0), (1.652, 9, 1), (1.625, 7, 1), (1.595, 7, 1)): # crown, behind the end of the parting
        a = np.pi + np.radians(np.linspace(-62, 62, w_)) + rng.normal(0, .05, w_); many([on(np.array(x), np.array(z0 + rng.uniform(-.006, .006))) for x in a], .030, (.0015, .0045 + .0028 * (k == 0)), (0, 1, 2), .88 + .1 * (k == 0), n=12)
    for s in (-1, 1):
        for lay, (of, sh, zs, step) in enumerate((((.0015, .0035), .62, (1.56, 1.60, 1.635), 25), ((.002, .006), .82, (1.575, 1.615, 1.65), 15))):
            for z0 in zs:
                a = np.arange(52 + 4 * lay, 172, step); a = ph(a + rng.uniform(-4, 4, len(a))); z = np.maximum(hz(a) + .006, z0 + rng.uniform(-.006, .006, len(a))); many([on(x * s, zz) for x, zz in zip(a, z)], .030, of, (0, 1, 2), sh)
        y = np.linspace(-.116, .026, 12); many([nz(np.array([s * .0045, yy, 1.70]) - C) * 1. for yy in y], .024, (.0012, .0085), (0, 1, 2), 1.0, n=13, lift=.002) # parting
        y = np.linspace(-.112, .030, 10); many([nz(np.array([s * .016, yy, 1.70]) - C) for yy in y], .028, (.0015, .0065), (0, 1, 2), .9, n=13); y = np.linspace(-.108, .0, 7); many([nz(np.array([s * .034, yy, 1.69]) - C) for yy in y], .028, (.0015, .006), (0, 1, 2), .9, n=13)
        a = ph(np.array([7, 15, 23, 31, 39, 47, 54, 60, 66, 71, 76, 82, 89, 96, 104, 112, 120, 128, 137, 147, 158, 169.])); many([on(x * s, hz(x) + .0006) for x in a], .021, (.0006, .0068), (0, 1, 3), 1.04, n=12, lift=.0015) # hairline
        a = ph(np.linspace(4, 72, 17)); many([on(x * s, hz(x) - .0008) for x in a + rng.uniform(-.02, .02, 17)], .012, (.0004, .0078), (3, 4), 1.05, n=11, lift=.002)
        for x in ph(np.linspace(6, 70, 22)) + rng.uniform(-.03, .03, 22): # baby hairs, short and fine, leaving the hairline forwards then back
            d0 = on(x * s, hz(x) - rng.uniform(0, .003)); X, D = path(d0, 6, .0004, .003 + rng.uniform(0, .003), 0, end=rng.uniform(.10, .2)); X += np.linspace(0, 1, 6)[:, None] ** 2 * rng.normal(0, .0035, 3); card(X, D, .007, 5, .0, 1., 1.05, seg=1)
        for _ in range(7): # loose strands that escaped at the temple and behind the ear
            x = ph(rng.choice([61, 116, 122, 128, 134]) + rng.uniform(-3, 3)); d0 = on(x * s, hz(x) + .002); p0 = C + d0 * (SK.r(d0) + .004); L_ = rng.uniform(.035, .085); t = np.linspace(0, 1, 7)[:, None]; X = p0 + np.array([s * .010, rng.uniform(-.01, .012), 0]) * np.sin(t * 2.2) + np.array([s * .004, .004, -L_]) * t + rng.normal(0, .003, 3) * np.sin(t * 5); sd, Q, nn, _, _ = B.sc.signed(X, B.n); X = X + nn * np.maximum(0, .004 - sd)[:, None]; card(X, np.broadcast_to(nz(np.array([s * 1., -.35, 0])), X.shape), .005, 5, 0, 1, 1.0, seg=1)
    V, F, U, N, K = np.concatenate(QV), np.concatenate(QF), np.concatenate(QU), np.concatenate(QN), np.concatenate(QK); R = nz(V - C); N = np.where(((N * R).sum(1) < 0)[:, None], -N, N); N = nz(N * .55 + R * .45)
    F = wind(V, F, N); parts.append(Part('hair_cards', 'hair', V, F, U, 'hair', W=np.broadcast_to(HEAD, (len(V), nJ)).copy(), col=np.repeat(K[:, None], 3, 1), meta={'n': N})); print('cards', len(QV), 'tris', len(tris(F)[0]))
    # cap: the scalp itself lifted 1.6 mm, with hair combed along it, so nothing shows through between cards
    fq = B.f[B.qb]; P = B.v; a = az(P); f = (P[:, 2] - hz(a)); ok = (B.headw > .5) & (np.linalg.norm(P - C, axis=1) < SK.r(P - C) + .0045 + .05 * (np.abs(P[:, 0]) < .055)); T = tris(fq[(f[fq].max(1) > -.004) & ok[fq].all(1)])[0]; (Vc, Nc), Fc, cv = clip(P, T, [B.n], f - .0045); e = np.clip((Vc[:, 2] - hz(az(Vc)) - .0045) / .01, 0, 1); Vc = Vc + Nc * (.0003 + .0016 * e)[:, None]; d = nz(Vc - C); ang = np.arccos(np.clip(d @ gd, -1, 1)); uu = np.arctan2(d[:, 0], d @ np.cross(gd, [1, 0, 0])); k = len(Vc); U = np.stack([6 / NS + (.06 + .88 * (np.abs(np.sin(uu * 2.5)))) / NS, .05 + .9 * ang / 2.6], 1); parts.append(Part('hair_cap', 'hair', Vc, np.concatenate([Fc, Fc[:, 2:]], 1), U, 'hair', W=np.broadcast_to(HEAD, (k, nJ)).copy(), col=np.full((k, 3), .55), meta={'n': nz(d)})); print('cap', len(Fc))
def braid(col_scene):
    sc, N = col_scene; rig = B.rig; A = GA + np.array([0, -.004, .012]); # centre line: falls from the nape over the cowl and down the back
    cps = [A, A + [0, .020, -.016], A + [.002, .038, -.060], (.006, .105, 1.36), (.010, .100, 1.28), (.012, .085, 1.18), (.012, .085, 1.08), (.010, .10, .985)]; X = spline(np.array(cps, 'f8'), 160); X0 = X.copy(); tk = np.linspace(0, 1, 160)
    for it in range(160):
        L_ = X.copy(); L_[1:-1] = (X[:-2] + X[2:]) / 2; X = X + (L_ - X) * .8; X[:, 1] -= .0006 * sstep(0, .1, tk); X[:3] = X0[:3]; sd, Q, nn, _, _ = sc.signed(X, N); off = .0185 - .005 * tk; nn[:, 1] = np.maximum(nn[:, 1], .2); nn = nz(nn); X = X + nn * (np.maximum(0, off - sd) * sstep(.02, .10, tk))[:, None]; X[:, 0] = X0[:, 0] + (X[:, 0] - X0[:, 0]) * .3
    X = resample(gaussian_filter1d(X, 2, axis=0, mode='nearest'), 160); L_ = np.linalg.norm(np.diff(X, axis=0), axis=1).sum(); print('braid length', L_, 'end z', X[-1, 2])
    T = nz(np.gradient(X, axis=0)); out = np.array([0, 1., 0]); O = nz(out - T * (T @ out)[:, None]); Sx = np.cross(T, O); nb = 8; cut = .84; n = 78; s = np.linspace(0, cut, n); at = lambda A, s: np.stack([np.interp(s * 159, np.arange(160), A[:, k]) for k in range(3)], 1); pitch = .066; ps = []
    grow = lambda s: .78 + .22 * sstep(0, .12, s) - .38 * sstep(.35, 1, s); tip = at(X, np.array([cut]))[0]
    for i in range(3):
        w = 2 * np.pi * (s * L_ / pitch + i / 3); g = grow(s); c = at(X, s); o_ = nz(at(O, s)); x_ = nz(at(Sx, s)); cl = sstep(0, .03, s) * (1 - .5 * sstep(cut - .03, cut, s)); Y = c + x_ * (np.sin(w) * .0135 * g * cl)[:, None] + o_ * (np.sin(2 * w) * .0062 * g * cl)[:, None]; r = .0112 * g; k = 9; Ty = nz(np.gradient(Y, axis=0)); e1 = nz(o_ - Ty * (o_ * Ty).sum(1)[:, None]); e2 = np.cross(Ty, e1); a = np.linspace(0, 2 * np.pi, k + 1); G = Y[:, None] + (e1[:, None] * (np.cos(a)[None, :, None] * .84) + e2[:, None] * np.sin(a)[None, :, None] * 1.06) * r[:, None, None]; G = np.swapaxes(G, 0, 1); tw = 1.1 * (s * L_ / pitch); u = np.linspace(0, 1, k + 1)[:, None]; uv = np.stack(np.broadcast_arrays((7 + .03 + .94 * np.abs(((u * 2 + i * .37) % 2) - 1)) / NS, (s[None] * L_ / .22 + u * .12)), -1)
        p = from_grid(f'braid_{i}', 'braid', G, 'braid', uv=uv); ps.append(p)
    # tie: madder thread wound round with two bronze beads, then the tuft
    t = T[int(cut * 159)]; ox = O[int(cut * 159)]; R = np.stack([np.cross(t, ox), ox, t], 1) * 1.; r = .0098; prof = [(.0060, -.004)] + [(r * (1.0 + .07 * (i % 2)), -.002 + i * .0014) for i in range(15)] + [(.0055, .021)]; tie = from_grid('braid_tie', 'cloth', lathe(prof, 16), 'hem', closed=True); tie.V = tie.V @ np.stack([-np.cross(t, ox), ox, t], 1).T + tip
    beads = [from_grid('braid_bead', 'leather', lathe([(.0075, -.0035), (.0108, -.0015), (.0118, .0), (.0108, .0015), (.0075, .0035)], 16), 'bronze_plain', closed=True) for _ in range(2)]
    for b_, h in zip(beads, (-.006, .0245)): b_.V = b_.V @ np.stack([-np.cross(t, ox), ox, t], 1).T + tip + t * h
    c0 = tip + t * .018; end = X[-1]; s2 = np.linspace(0, 1, 9); ctr = at(X, cut + .03 + (1 - cut - .03) * s2); rr = np.array([.0060, .0095, .0118, .0122, .0112, .0092, .0066, .0038, .0008]); a = np.linspace(0, 2 * np.pi, 11); o2, x2 = at(O, cut + .03 + .13 * s2), at(Sx, cut + .03 + .13 * s2); G = ctr[:, None] + (o2[:, None] * np.cos(a)[None, :, None] * .8 + x2[:, None] * np.sin(a)[None, :, None]) * rr[:, None, None]; G = np.swapaxes(G, 0, 1); uv = np.stack(np.broadcast_arrays((7 + .03 + .94 * np.abs(np.linspace(-1, 1, 11)[:, None])) / NS, s2[None] * .5), -1); ps.append(from_grid('tuft', 'braid', G, 'braid', uv=uv))
    # chain bones along the centre line
    names = [f'braid_{i + 1:02d}' for i in range(nb)]; sb = np.linspace(.03, 1., nb + 1); Pb = at(X, sb); out_ = []; par = 'DEF-head'
    for i in range(nb): y = nz(Pb[i + 1] - Pb[i]); z = nz(np.array([0, 1., 0]) - y * y[1]); out_.append((names[i], par, Pb[i], np.stack([np.cross(y, z), y, z], 1))); par = names[i]
    def bw(P): # weights along the chain by projected arclength
        d = ((P[:, None] - X[None]) ** 2).sum(-1).argmin(1) / 159; return d
    for p in ps + [tie] + beads: p.meta['chain'] = ('braid', bw(p.V) if p.name.startswith(('braid_0', 'braid_1', 'braid_2', 'tuft')) else np.full(len(p.V), cut + .01), sb, names, 'DEF-head')
    # loose hairs along the braid
    global QV, QF, QU, QN, QK, o; QV, QF, QU, QN, QK, o = [], [], [], [], [], 0
    for _ in range(70):
        a = rng.uniform(0, cut - .1); n = 7; s_ = np.linspace(a, a + rng.uniform(.05, .16), n); th = rng.uniform(-2.2, 2.2); rad = (.0205 if abs(th) > 1 else .0165) * grow(s_) + np.sin(np.linspace(0, np.pi, n)) * rng.uniform(.0005, .0045); w = th + np.linspace(0, rng.uniform(-.9, .9), n); Dn = at(O, s_) * np.cos(w)[:, None] + at(Sx, s_) * np.sin(w)[:, None]; card(at(X, s_) + Dn * rad[:, None] * np.array([1, 1, 1]), Dn, .008, rng.choice([4, 5]), 0, 1, .95, seg=1)
    for _ in range(26): # tuft ends
        n = 6; a = rng.uniform(0, 2 * np.pi); s_ = np.linspace(cut + .03, 1, n); rad = np.array([.006, .011, .0135, .0135, .012, .009]) * rng.uniform(.85, 1.15); Dn = at(O, s_) * np.cos(a) * .8 + at(Sx, s_) * np.sin(a); Y = at(X, s_) + Dn * rad[:, None]; Y[-1] += T[-1] * rng.uniform(0, .03); card(Y, Dn, .010, rng.choice([3, 4]), .1, 1, .95, seg=1)
    V = np.concatenate(QV); q = Part('braid_cards', 'hair', V, wind(V, np.concatenate(QF), np.concatenate(QN)), np.concatenate(QU), 'hair', col=np.repeat(np.concatenate(QK)[:, None], 3, 1), meta={'n': np.concatenate(QN)}); q.meta['chain'] = ('braid', bw(V), sb, names, 'DEF-head'); ps.append(q); print('braid tris', sum(len(tris(p.F)[0]) for p in ps)); return ps + [tie] + beads, out_
def strands(W=2048, H=2048): # paint strips of hair
    cw = W // NS; a = np.zeros((H, W), 'f4'); z = np.full((H, W), -1., 'f4'); tone = np.zeros((H, W), 'f4'); nx = np.zeros((H, W), 'f4'); v = np.linspace(0, 1, H); yy = np.arange(H)
    spec = [(330, .9, 1.9), (280, .95, 1.9), (230, 1., 1.8), (150, .9, 1.7), (70, .8, 1.6), (16, .6, 1.5), (520, 9, 2.0), (520, 9, 2.0)]
    for c, (n, ln, wd) in enumerate(spec):
        dense = c >= 6; lim = cw * (.5 if dense else .47); xs = rng.uniform(-1, 1, n); xs = xs if dense else np.sign(xs) * np.abs(xs) ** .85; clump = rng.normal(0, .05, 24)
        for q in range(n):
            x0 = xs[q]; per = 1 if dense else 0; w1, w2 = rng.uniform(.6, 1.6), rng.uniform(2, 4); wob = (.030 * np.sin(2 * np.pi * (np.round(w1) * v if per else w1 * v) + rng.uniform(0, 6)) + .012 * np.sin(2 * np.pi * (np.round(w2) * v if per else w2 * v) + rng.uniform(0, 6))) * (1.6 if c in (4, 5) else 1); k = int((x0 + 1) * 11.9); cx = (k + .5) / 12 - 1; conv = 0 if dense else .35 * sstep(.2, 1, v) * (clump[k] * 3); x = x0 * (1 - (0 if dense else .25 * sstep(.5, 1, v))) + wob + conv + (cx - x0) * (0 if dense else .45 * sstep(.3, 1, v)); L_ = 2 if dense else min(1, rng.beta(5, 1.4) * 1.08); st = 0 if dense else .15 * rng.beta(1.2, 2.2) + .045 * abs(clump[k]) / .05 * .5 + (0 if c < 3 else rng.uniform(0, .05)); al = (sstep(0, .03, v - st) * sstep(0, .10, L_ - v)) if not dense else np.ones(H); px = cw * (c + .5) + np.clip(x, -1, 1) * lim; hw = wd * rng.uniform(.7, 1.35) * (.45 + .55 * sstep(0, .25, L_ - v)); depth = rng.random(); t0 = rng.normal(0, 1)
            for dx in range(-3, 4):
                ix = np.round(px).astype(int) + dx; d = (ix - px) / np.maximum(hw, .3); cov = np.clip(1.25 - np.abs(d) * .95, 0, 1) * al; ok = (ix >= cw * c + 2) & (ix < cw * (c + 1) - 2) & (cov > .06); i, j, cv = yy[ok], ix[ok], cov[ok]; a[i, j] = np.maximum(a[i, j], cv); zz = depth * .8 + .2 * (1 - d[ok] ** 2); up = zz > z[i, j]; i, j = i[up], j[up]; z[i, j] = zz[up]; tone[i, j] = t0; nx[i, j] = np.clip(d[ok][up], -1, 1)
    z = np.where(z < 0, 0, z); m = a > .02; base = np.array([.0135, .0092, .0076]); K = (.42 + .62 * z ** 1.3) * (1 + .22 * tone) * (1 + .15 * gaussian_filter1d(rng.normal(0, 1, (H, 1)), 90, axis=0) * 6); warm = np.clip(.5 + tone * .35, 0, 1)[..., None]; col = base * (1 - warm) + np.array([.0205, .0125, .0088]) * warm; col = col * np.clip(K, .2, 2.2)[..., None]
    # bleed colour out into the transparent texels
    g = gaussian_filter(np.where(m[..., None], col, 0), (6, 3, 0)); gw = gaussian_filter(m.astype('f4'), (6, 3)); col = np.where(m[..., None], col, np.where(gw[..., None] > 1e-3, g / np.maximum(gw[..., None], 1e-3), base)); c_ = np.clip(col, 0, 1); srgb = np.where(c_ < .0031308, c_ * 12.92, 1.055 * c_ ** (1 / 2.4) - .055)
    nrm = np.stack([nx * .55 + .0 * z, np.zeros_like(nx), np.ones_like(nx)], -1); nrm = nz(nrm) * .5 + .5; nrm = np.where(m[..., None], nrm, [.5, .5, 1]); ao = np.clip(.45 + .6 * z, 0, 1); rg = np.clip(.56 + .14 * (1 - z) + .04 * tone, .42, .8)
    os.makedirs(S + '/tex', exist_ok=True); a8 = lambda x: (np.clip(x, 0, 1) * 255 + .5).astype('u1'); Image.fromarray(np.dstack([a8(srgb), a8(a)])).save(S + '/tex/hair_col.png'); Image.fromarray(a8(nrm)).save(S + '/tex/hair_nrm.png'); Image.fromarray(a8(np.dstack([ao, rg, np.zeros_like(ao)]))).save(S + '/tex/hair_orm.png'); print('strand atlas', [round(float((a[:, c * cw:(c + 1) * cw] > .4).mean()), 2) for c in range(NS)])
if __name__ == '__main__':
    if 'notex' not in sys.argv: strands()
    build(); d = np.load(S + '/drape.npz'); cos = pickle.load(open(S + '/costume.pkl', 'rb')); cs = []
    for k in ('cowl', 'tail_a', 'tail_b', 'back'): g = d[k]; g = np.concatenate([g, g[:, :1]], 1) if k == 'cowl' else g; v = g.reshape(-1, 3); t = tris(gridF(*g.shape[:2]))[0]; cs.append((v, t, vnormals(v, t)))
    from drape import proxy, part3; px = proxy([part3(p) for p in cos if p.name.startswith(('choli', 'cuirass', 'cross', 'lamellae', 'sash', 'belt')) and p.name != 'belt_studs'] + cs); ps, bones = braid((Scene(px[0], px[1]), px[2])); parts += ps
    for p in parts: # combed hair stands off the crown, rising from the hairline: rounds the top of the head
        if p.name in ('hair_cards', 'hair_cap'): d = nz(p.V - C); k = sstep(.30, .97, d @ nz(np.array([0, .30, .95]))) * sstep(.002, .050, p.V[:, 2] - hz(az(p.V))); p.V = p.V + d * (.0095 * k + .0050 * np.exp(-(p.V[:, 0] / .021) ** 2) * sstep(.004, .032, p.V[:, 2] - hz(az(p.V))) * sstep(.1, .5, d[:, 2]))[:, None]
    pickle.dump((parts, bones), open(S + '/hair.pkl', 'wb')); print('hair tris', sum(len(tris(p.F)[0]) for p in parts))
