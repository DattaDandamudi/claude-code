"""Step 4. Simulated cloth: antariya (running dhoti, one grid per leg sewn at the centre seam), pleated panels, uttariya cowl and its two tails. Writes S/drape.npz with full-resolution grids."""
import sys; from geo import *; import pickle
B = Body(); J = B.J; cos = pickle.load(open(S + '/costume.pkl', 'rb')); rng = np.random.default_rng(3); SUB = 12; h2 = (1 / 60 / SUB) ** 2
TORSO = Hull(B.torso, (0, -.045, 1.36), (0, -.035, .84), 0, 1, nt=72, na=144, sm=(1.6, 2.0)); tz = lambda z: (1.36 - z) / .52
def scene(ps, body=True):
    V, F, N, o = ([B.v], [B.T], [B.n], len(B.v)) if body else ([], [], [], 0)
    for v, t, n in ps: V.append(v); F.append(t + o); N.append(n); o += len(v)
    V = np.concatenate(V); return Scene(V, np.concatenate(F)), np.concatenate(N)
def part3(p): t = tris(p.F)[0]; return p.V, t, vnormals(p.V, t)
def proxy(ps, far=.06): # one smooth closed collider: skin pushed out to just beyond whatever is worn over it
    V, F, _ = zip(*ps); o = np.cumsum([0] + [len(v) for v in V]); sc = Scene(np.concatenate(V), np.concatenate([f + k for f, k in zip(F, o)])); t, k, _ = sc.ray(B.v + B.n * far, -B.n, 0, far); D = np.where((k >= 0) & B.isb, far - t, 0); D = np.where(B.arm > .6, np.minimum(D, .012), D); E = np.concatenate([B.T[:, [0, 1]], B.T[:, [1, 2]], B.T[:, [2, 0]]]); E = np.concatenate([E, E[:, ::-1]])
    for _ in range(3): M = D.copy(); np.maximum.at(M, E[:, 0], D[E[:, 1]]); D = M
    D = smooth(D[:, None], B.T, 6, .6)[:, 0]; n = smooth(B.n, B.T, 4, .5); n = nz(n); V = smooth(B.v + n * D[:, None], B.T, 4, .5); return V, B.T, vnormals(V, B.T)
def links(id, du, dv, shear=4., bend=30., bendv=None): # id: (m,n) vertex ids of a cloth sheet, du,dv rest spacing
    E, L0, C = [], [], []; bendv = bendv or bend
    def a(x, y, l, c): E.append(np.stack([x.ravel(), y.ravel()], 1)); L0.append(np.broadcast_to(l, x.shape).ravel()); C.append(np.full(x.size, c))
    DU = np.broadcast_to(np.asarray(du, 'f8').reshape(-1, 1) if np.ndim(du) else du, (id.shape[0], 1)); a(id[:-1], id[1:], dv, 0); a(id[:, :-1], id[:, 1:], DU, 0); dg = np.sqrt(DU[:-1] ** 2 + dv ** 2); a(id[:-1, :-1], id[1:, 1:], dg, shear * h2); a(id[:-1, 1:], id[1:, :-1], dg, shear * h2); a(id[:-2], id[2:], 2 * dv, bendv * h2); a(id[:, :-2], id[:, 2:], 2 * DU, bend * h2); E, L0, C = np.concatenate(E), np.concatenate(L0), np.concatenate(C); k = E[:, 0] != E[:, 1]; p = rng.permutation(k.sum()); return E[k][p], L0[k][p], C[k][p]
def antariya(n=100, m=84, width=.74, length=.685):
    dt = (.955, .352); jc = int(m * .40); X = np.zeros((2, m, n + 1, 3)); al = np.linspace(0, 1, n + 1); j = np.arange(m) / (m - 1)
    for q, s in enumerate('LR'):
        sg = 1 if s == 'L' else -1; A, K, F = J[f'DEF-thigh.{s}'], J[f'DEF-shin.{s}'], J[f'DEF-foot.{s}']; H = Hull(B.sc, K, F, .0, .6, nt=40, na=72, rmax=.10, sm=(1.5, 2))
        for i in range(m):
            z = dt[0] + (dt[1] - dt[0]) * j[i]; u = min(1, i / jc); e = u ** 1.6; c = A + (K - A) * ((A[2] - z) / (A[2] - K[2])) if z > K[2] else K + (F - K) * ((K[2] - z) / (K[2] - F[2])); ct = np.array([0, -.045, z]) * (1 - e) + np.array([abs(c[0]), c[1], z]) * e; a = (0 - np.pi / 2 * e) * (1 - al) + (np.pi + np.pi / 2 * e) * al
            hz = max(z, .86); rt = TORSO.p(a, np.full(n + 1, tz(hz)), .004)[0]; rt = np.hypot(rt[:, 0] - 0, rt[:, 1] + .045); leg = .118 - .050 * sstep(.62, .36, z); r = rt * (1 - e) + leg * e + .012 * np.sin(np.pi * j[i])
            pl = (.011 * (1 - sstep(0, .5, j[i])) * np.cos(2 * np.pi * 15 * al) + .010 * np.cos(2 * np.pi * 9 * al + 1) * np.sin(np.pi * j[i]) + .007 * sstep(.6, 1, j[i]) * np.cos(2 * np.pi * 13 * al)) * np.clip(np.sin(np.pi * al) * 6, 0, 1); r = r + pl; x = ct[0] + r * np.sin(a); y = ct[1] - r * np.cos(a); zz = np.full(n + 1, z)
            if z < K[2] + .02: pass
            if i == m - 1: aa = a; P, N = H.p(np.arctan2(np.sin(a) * 1, np.cos(a)), np.full(n + 1, (K[2] - z) / (K[2] - F[2])), .004 + .004 * (1 + np.cos(2 * np.pi * 13 * al))); # cuff follows the calf
            if i < jc: x[0] = x[-1] = 0
            X[q, i] = np.stack([x * sg, y, zz], 1)
            if i == m - 1: cc = H.A + H.ax * H.len * (K[2] - z) / (K[2] - F[2]); D = np.stack([np.sin(a) * sg, -np.cos(a), 0 * a], 1); R, _, _ = B.sc.ray(cc + D * .10, -D, 0, .1); X[q, i] = cc + D * (.10 - R + .004 + .004 * (1 + np.cos(2 * np.pi * 13 * al)))[:, None]
            if i == 0: P, _ = TORSO.p(a * sg, np.full(n + 1, tz(z)), .005 + .0045 * (1 + np.cos(2 * np.pi * 15 * al))); X[q, i] = P
        for i in range(jc, m): X[q, i, 0] = X[q, i, -1] = (X[q, i, 0] + X[q, i, -1]) / 2
    idx = np.arange(2 * m * (n + 1)).reshape(2, m, n + 1); rep = idx.copy(); rep[1, :jc, 0] = idx[0, :jc, 0]; rep[1, :jc, -1] = idx[0, :jc, -1]
    for q in (0, 1): rep[q, jc:, -1] = idx[q, jc:, 0]
    rep[1, jc, 0] = rep[1, jc, -1] = rep[0, jc, 0]; u, inv = np.unique(rep, return_inverse=True); inv = inv.reshape(rep.shape); P = X.reshape(-1, 3)[u]; w = np.ones(len(u)); w[inv[:, 0].ravel()] = 0; w[inv[:, -1].ravel()] = 0
    du, dv = width / n, length / (m - 1); E, L0, C = zip(*[links(inv[q], du, dv) for q in (0, 1)]); E, L0, C = map(np.concatenate, (E, L0, C)); R = X.copy(); al2 = al * width; flat = np.stack([np.stack([al2 + q * 2, np.zeros(n + 1)], 1)[None].repeat(m, 0) for q in (0, 1)]); flat = np.concatenate([flat[..., :1], (np.arange(m) * dv)[None, :, None, None] * np.ones((2, m, n + 1, 1)), np.zeros((2, m, n + 1, 1))], -1).reshape(-1, 3)[u]
    for stage, (fr, wind) in enumerate(((50, (0, 0, 0)), (40, (0, .6, 0)))): P = cloth(B.sc, B.n, P, w, E, L0, C, flat, frames=fr, sub=SUB, iters=5, damp=3.5, thick=.005, fric=.25, selfr=.0065, wind=wind)
    return P[inv], dict(width=width, length=length)
def panel(sc, N, th0, half, width, length, pleats, n, m, z=.962, off=.012, hem=None, ph=0., frames=70, amp=.010, spread=1.25, wind=(0, 0, 0), bend=10.):
    """gathered cloth hanging from the belt. th in degrees"""
    s = np.linspace(0, 1, n); t = np.linspace(0, 1, m); tri = np.abs(((s * pleats + ph) % 1) * 2 - 1); tri = sstep(0, 1, tri); th = np.radians(th0) + np.radians(half) * (2 * s - 1); X = np.zeros((m, n, 3)); ln = length if hem is None else length
    top, nn = TORSO.p(th, np.full(n, tz(z)), off + .007 * tri); flatarc = np.linalg.norm(np.diff(TORSO.p(th, np.full(n, tz(z)), off)[0], axis=0), axis=1).sum(); dut = np.linalg.norm(np.diff(top, axis=0), axis=1).sum() / (n - 1); side = nz(np.cross([0, 0, 1.], nz(nn.mean(0) * [1, 1, 0]))); mid = top.mean(0)
    gk = sstep(0, .16, t); dur = dut * (1 - gk) + width / (n - 1) * gk; wr = flatarc * (1 + (spread - 1) * t); amps = np.sqrt(np.maximum(0, (dur * (n - 1)) ** 2 - wr ** 2)) / pleats / 2
    for i in range(m): X[i] = top + side * ((top - mid) @ side)[:, None] * (spread - 1) * t[i] + nz(nn.mean(0) * [1, 1, 0]) * (.030 * np.sin(t[i] * np.pi / 2) + (tri - .5) * (amps[i] - .007 * (i < 6)) * (i > 0))[:, None]; X[i, :, 2] = top[:, 2] - t[i] * length
    id = np.arange(m * n).reshape(m, n); du, dv = width / (n - 1), length / (m - 1); E, L0, C = links(id, dur, dv, shear=3., bend=bend, bendv=60.)
    if hem is not None: # shorten columns for a shaped hem: rest length of each vertical scaled
        k = hem(s); col = E % n; row = E // n; f = (k[col[:, 0]] + k[col[:, 1]]) / 2; dy = np.abs(row[:, 0] - row[:, 1]); dx = np.abs(col[:, 0] - col[:, 1]); L0 = np.where(dy > 0, np.hypot(dx * du, dy * dv * f), L0); X[..., 2] = top[None, :, 2] - t[:, None] * length * k[None]
    w = np.ones(m * n); w[:n] = 0; flat = np.stack(np.broadcast_arrays(s[None] * width, t[:, None] * length, 0.), -1).reshape(-1, 3); P = cloth(sc, N, X.reshape(-1, 3), w, E, L0, C, flat, frames=frames, sub=SUB, iters=5, damp=3., thick=.006, fric=.25, selfr=min(.0062, du * 1.1), wind=wind); return P.reshape(m, n, 3)
def grid3(G, closed=False): m, n = G.shape[:2]; V = G.reshape(-1, 3); T = tris(gridF(m, n))[0]; return V, T, vnormals(V, T)
def cowl(sc, N, n=168, m=40, width=.30, layers=4, circ=.90):
    u = np.arange(n) * 2 * np.pi / n; v = np.linspace(0, 1, m); k = v * layers; t = k % 1; t = np.where(np.floor(k) % 2 == 0, t, 1 - t); lw = width / layers; X = np.zeros((m, n, 3))
    nz_ = sum(a * np.sin(f * u[None] + p + v[:, None] * q) for a, f, p, q in ((.0045, 3, .4, 4), (.003, 5, 2.1, -6), (.002, 8, .7, 9), (.0012, 13, 3.3, 5)))
    r = .102 + lw * t[:, None] * (.80 + .22 * np.cos(u[None] - 2.6)) + nz_; c = np.array([0, -.018, 1.440]); X[..., 0] = c[0] + r * 1.10 * np.sin(u); X[..., 1] = c[1] - r * np.cos(u); X[..., 2] = c[2] + .0098 * k[:, None] + nz_ * .8 - .030 * np.cos(u)[None] * (r - .05) / .08
    idx = np.arange(m * n).reshape(m, n); id2 = np.concatenate([idx, idx[:, :2]], 1); E, L0, C = links(id2, circ / n, width / (m - 1), shear=3., bend=12., bendv=12.); k = (E.max(1) >= 0); flat = np.stack(np.broadcast_arrays(u[None] * 1.0, v[:, None] * width, 0.), -1).reshape(-1, 3); w = np.ones(m * n)
    P = cloth(sc, N, X.reshape(-1, 3), w, E, L0, C, flat, frames=80, sub=SUB, iters=5, damp=4., thick=.006, fric=.55, selfr=.0062); return P.reshape(m, n, 3)
def hull(Gs, z0=1.00, z1=.34, n=72, na=128): # smooth, never-narrowing skirt round the draped legs, so hanging ends have no pleat or hem to catch on
    P = np.concatenate([G.reshape(-1, 3) for G in Gs]); z = np.linspace(z0, z1, n); a = np.arange(na) * 2 * np.pi / na; d = np.stack([np.sin(a), -np.cos(a)], 1); c = np.array([0, P[:, 1].mean()]); H = np.zeros((n, na))
    for i, zz in enumerate(z): m = np.abs(P[:, 2] - zz) < .018; H[i] = ((P[m, :2] - c) @ d.T).max(0) if m.any() else H[i - 1]
    H = np.maximum.accumulate(H, 0)
    for _ in range(6): H = (H + np.roll(H, 1, 1) + np.roll(H, -1, 1)) / 3; H[1:-1] = (H[1:-1] * 2 + H[:-2] + H[2:]) / 4
    dh = (np.roll(H, -1, 1) - np.roll(H, 1, 1)) / (4 * np.pi / na); t = np.stack([np.cos(a), np.sin(a)], 1); q = c + H[..., None] * d + dh[..., None] * t; G = np.concatenate([q, np.broadcast_to(z[:, None, None], (n, na, 1))], 2); G = np.concatenate([G, G[:, :1]], 1); v, f, nn = grid3(G)
    if ((v[:, :2] - c) * nn[:, :2]).sum() < 0: f, nn = f[:, ::-1], -nn
    return v, f, nn
def tail(sc, N, th0, half, z, length, width, pleats, n, m, wind, off): return panel(sc, N, th0, half, width, length, pleats, n, m, z=z, off=off, spread=1.5, bend=40., wind=wind, frames=90, hem=lambda s: 1 - .10 * s)
if __name__ == '__main__':
    out = dict(np.load(S + '/drape.npz')) if os.path.exists(S + '/drape.npz') else {}; do = sys.argv[1:] or ['legs', 'panels', 'cowl']; import time; t0 = time.time()
    if 'legs' in do: G, info = antariya(); out['leg_L'], out['leg_R'] = G[0], G[1]; out['leg_info'] = np.array([info['width'], info['length']]); print('legs', time.time() - t0)
    if 'panels' in do:
        g = [grid3(out['leg_L']), (lambda v, t, n: (v, t[:, ::-1], -n))(*grid3(out['leg_R']))]; sc, N = scene(g)
        out['front'] = panel(sc, N, 2, 30, .46, .50, 9, 91, 61, hem=lambda s: 1 - .16 * np.abs(2 * s - 1) ** 1.5); out['back'] = panel(sc, N, 183, 28, .40, .42, 7, 71, 51, hem=lambda s: 1 - .22 * np.abs(2 * s - 1) ** 1.3)
        out['side_L'] = panel(sc, N, 84, 32, .40, .33, 7, 71, 41, off=.011, hem=lambda s: .72 + .28 * np.sin(np.pi * np.clip(s * .8 + .2, 0, 1))); out['side_R'] = panel(sc, N, -84, 32, .38, .28, 7, 71, 37, off=.011, ph=.3, hem=lambda s: .72 + .28 * np.sin(np.pi * np.clip(s * .8 + .1, 0, 1))); print('panels', time.time() - t0)
    if 'cowl' in do or 'tails' in do:
        g = [part3(p) for p in cos if p.name.startswith(('choli', 'cuirass', 'cross', 'boss_b', 'lamellae', 'sash', 'belt', 'pouch', 'flap')) and p.name != 'belt_studs']; flip = lambda v, t, n: (v, t[:, ::-1], -n); g = [proxy(g)]; g += [grid3(out['leg_L']), flip(*grid3(out['leg_R'])), grid3(out['back'])]; sc, N = scene(g, False)
        out['cowl'] = cowl(sc, N) if 'cowl' in do else out['cowl']; print('cowl', time.time() - t0); c = np.concatenate([out['cowl'], out['cowl'][:, :1]], 1); cp = smooth(c.reshape(-1, 3), tris(gridF(*c.shape[:2]))[0], 12, .5).reshape(c.shape); sc, N = scene([g[0], hull([out[k] for k in ('leg_L', 'leg_R', 'back', 'side_L', 'side_R')])], False); out['tail_a'] = tail(sc, N, 153, 15, 1.368, .86, .200, 3, 33, 101, (.2, 1.0, 0), .016); out['tail_b'] = tail(sc, N, 206, 14, 1.368, .68, .185, 3, 33, 81, (-.2, 1.0, 0), .016); print('tails', time.time() - t0)
    np.savez(S + '/drape.npz', **out)
