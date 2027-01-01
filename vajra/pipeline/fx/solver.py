# Small incompressible solvers for the flipbooks:  python3 pipeline/fx/solver.py <sim dir> [puff billow fireball flame] [n]
# 3D: semi-Lagrangian velocity, vorticity confinement, buoyancy, pressure by FFT. Density is not advected but looked up through the inverse flow map, so the detail laid into the first frame is folded and
# stretched and never blurred away. (Mantaflow at a size this machine can bake gave cotton wool: see sim.py, kept for larger machines.)
# 2D: a flame sheet at 256 x 256. Gas leaves the fuel, burns along a reaction coordinate, rises because it is hot; the picture is where it is still burning.
import numpy as np, sys, os, time
from scipy import ndimage as ndi, fft as sf
OUT = sys.argv[1]; what = [a for a in sys.argv[2:] if not a.isdigit()] or ['puff', 'billow', 'fireball', 'flame']; NN = ([int(a) for a in sys.argv[2:] if a.isdigit()] or [80])[0]; N = 64; os.makedirs(OUT, exist_ok=True)

class Flow3:
    def __init__(s, n, h=2.0):
        s.n = n; s.dx = h / n; s.u = np.zeros((3, n, n, n), np.float32); g = (np.stack(np.meshgrid(*[np.arange(n)] * 3, indexing='ij')).astype(np.float32) + 0.5) * s.dx - h / 2; s.g = g; s.M = g.copy(); s.i = np.stack(np.meshgrid(*[np.arange(n)] * 3, indexing='ij')).astype(np.float32)
        k = [sf.fftfreq(n), sf.fftfreq(n), sf.rfftfreq(n)]; K = np.meshgrid(*[np.sin(2 * np.pi * a) for a in k], indexing='ij'); s.K = [a.astype(np.float32) for a in K]; q = sum(a * a for a in K); q[q < 1e-9] = 1; s.k2 = q.astype(np.float32); r = np.sqrt((g ** 2).sum(0)); s.wall = np.clip((1.0 - np.abs(g).max(0)) * 6, 0, 1)
    def adv(s, a, B): return ndi.map_coordinates(a, B, order=1, mode='nearest')
    def step(s, dt, buoy=None, vort=0.0, drag=0.0):
        u = s.u; B = s.i - u * (dt / s.dx); s.M = np.stack([s.adv(c, B) for c in s.M]); u = np.stack([s.adv(c, B) for c in u])
        if buoy is not None: u[2] += dt * buoy
        if vort:
            d = lambda a, ax: (np.roll(a, -1, ax) - np.roll(a, 1, ax)) * 0.5 / s.dx; w = np.stack([d(u[2], 1) - d(u[1], 2), d(u[0], 2) - d(u[2], 0), d(u[1], 0) - d(u[0], 1)]); m = np.sqrt((w ** 2).sum(0)); G = np.stack([d(m, a) for a in range(3)]); G /= np.sqrt((G ** 2).sum(0)) + 1e-4; u += dt * vort * s.dx * np.stack([G[1] * w[2] - G[2] * w[1], G[2] * w[0] - G[0] * w[2], G[0] * w[1] - G[1] * w[0]])
        if drag: u *= np.exp(-drag * dt)
        u *= s.wall; F = [sf.rfftn(c, workers=2) for c in u]; div = sum(k * f for k, f in zip(s.K, F)) / s.k2; s.u = np.stack([sf.irfftn(f - k * div, s=(s.n,) * 3, workers=2) for k, f in zip(s.K, F)]).astype(np.float32)

def rough(rng, P, f, octv=3, warp=0.0):
    """Billowy noise of position (3,...): |sum of waves|, cheap and without a lattice."""
    o = 0; k = 1
    for j in range(octv):
        a = 0
        for _ in range(5): d = rng.normal(size=3); d /= np.linalg.norm(d); a = a + np.sin((P[0] * d[0] + P[1] * d[1] + P[2] * d[2]) * f * (0.75 + 0.5 * rng.random()) + rng.random() * 6.28)
        o = o + k * np.abs(a) / 2.2; f *= 2.1; k *= 0.55
    return o / 1.8

def blobs(rng, P, C, r, f=9, rough_=0.5):
    d = np.full(P.shape[1:], -1e9, np.float32)
    for c, q in zip(C, r): d = np.maximum(d, 1 - np.sqrt(sum((P[i] - c[i]) ** 2 for i in range(3))) / q)
    return d - rough_ * (rough(rng, P, f) - 0.35)

def stir(rng, P, f, amp, K=9):
    """Divergence-free random motion to start from."""
    V = np.zeros_like(P)
    for _ in range(K): k = rng.normal(size=3); k /= np.linalg.norm(k); a = np.cross(k, rng.normal(size=3)); a /= np.linalg.norm(a) + 1e-9; V += (amp / np.sqrt(K) * 1.6 * np.sin((P[0] * k[0] + P[1] * k[1] + P[2] * k[2]) * f * (0.7 + 0.6 * rng.random()) + rng.random() * 6.28))[None] * a[:, None, None, None].astype(np.float32)
    return V

def puff(n):   # dust: uneven jets, every one rolls up, then the whole thing loses its speed and hangs
    F = Flow3(n); rng = np.random.default_rng(8); J = 17; C = []; r = []; u = np.zeros_like(F.u)
    for i in range(J): z = 1 - 2 * (i + 0.5) / J; a = i * 2.399; q = np.sqrt(1 - z * z); d = np.array([np.cos(a) * q, np.sin(a) * q, z]); k = rng.uniform(0.35, 1.25); c = d * rng.uniform(0.12, 0.22); C.append(c); r.append(rng.uniform(0.13, 0.21)); u += (np.exp(-sum((F.g[j] - c[j] * 1.3) ** 2 for j in range(3)) / 0.010) * k * 3.0)[None] * d[:, None, None, None]
    env = np.exp(-(F.g ** 2).sum(0) / 0.22); F.u = (u + stir(rng, F.g, 8, 0.9) * env + stir(rng, F.g, 17, 0.7) * env).astype(np.float32); D, V = [], []; dt = 0.018
    for f in range(N):
        for _ in range(2): F.step(dt, buoy=None, vort=8.0 * np.exp(-f / 24), drag=0.3)
        b = blobs(np.random.default_rng(2), F.M, C, r, 10, 0.55); q = f / (N - 1); d = np.clip(b * 2.6, 0, 1) * np.exp(-1.0 * q); d = np.clip(d - 0.15 * q * (0.4 + rough(np.random.default_rng(5), F.M, 14, 2)), 0, None); D.append(d.astype(np.float16)); V.append(np.moveaxis(F.u[:, ::2, ::2, ::2], 0, -1).astype(np.float16)); tick('puff', f)
    save('puff', density=D, velocity=V)

def wisp(n):   # thin sheets in air that is still turning: what is left of smoke after a while
    F = Flow3(n); rng = np.random.default_rng(5); C = rng.normal(size=(9, 3)) * np.array([0.27, 0.27, 0.22]); A = [np.linalg.qr(rng.normal(size=(3, 3)))[0] for _ in C]; S = [np.array([rng.uniform(0.24, 0.4), rng.uniform(0.12, 0.25), rng.uniform(0.05, 0.09)]) for _ in C]; env = np.exp(-(F.g ** 2).sum(0) / 0.5)
    F.u = ((stir(rng, F.g, 3.4, 0.75) + stir(rng, F.g, 7.5, 0.55) + stir(rng, F.g, 15, 0.35)) * env).astype(np.float32); D, V = [], []; dt = 0.022
    def dens(P):
        d = 0
        for c, a, s in zip(C, A, S): q = [sum((P[i] - c[i]) * a[i, j] for i in range(3)) / s[j] for j in range(3)]; d = d + np.exp(-sum(x * x for x in q))
        return np.clip(d * (0.35 + 1.1 * rough(np.random.default_rng(4), P, 11, 3)) - 0.12, 0, 1.3)
    for f in range(N):
        for _ in range(2): F.step(dt, vort=6.0 * np.exp(-f / 40), drag=0.12)
        q = f / (N - 1); d = np.clip(dens(F.M) - 0.22 * q, 0, None) * (1 - 0.6 * q); D.append(d.astype(np.float16)); V.append(np.moveaxis(F.u[:, ::2, ::2, ::2], 0, -1).astype(np.float16)); tick('wisp', f)
    save('wisp', density=D, velocity=V)

def billow(n): # smoke let go hot: rolls up into a cap with folds, then thins
    F = Flow3(n); rng = np.random.default_rng(3); C = [np.array([rng.normal() * 0.13, rng.normal() * 0.13, -0.52 + rng.normal() * 0.05]) for _ in range(7)]; r = [rng.uniform(0.17, 0.27) for _ in C]; D, V = [], []; dt = 0.024
    for f in range(N):
        for _ in range(2): b = np.clip(blobs(np.random.default_rng(4), F.M, C, r, 8, 0.45) * 2.4, 0, 1); F.step(dt, buoy=b * 3.3 * np.exp(-f / 30), vort=6.0, drag=0.25)
        q = f / (N - 1); d = np.clip(blobs(np.random.default_rng(4), F.M, C, r, 8, 0.45) * 2.4, 0, 1) * np.exp(-1.2 * q); d = np.clip(d - 0.16 * q * (0.3 + rough(np.random.default_rng(6), F.M, 13, 2)), 0, None); D.append(d.astype(np.float16)); V.append(np.moveaxis(F.u[:, ::2, ::2, ::2], 0, -1).astype(np.float16)); tick('billow', f)
    save('billow', density=D, velocity=V)

def fireball(n):
    F = Flow3(n); rng = np.random.default_rng(12); C = []; r = []; u = np.zeros_like(F.u)
    for i in range(9): a = i * 2.399; z = rng.uniform(-0.5, 0.9); q = np.sqrt(max(0, 1 - z * z)); d = np.array([np.cos(a) * q, np.sin(a) * q, z]); c = d * 0.12 - np.array([0, 0, 0.28]); C.append(c); r.append(rng.uniform(0.13, 0.20)); k = rng.uniform(1.0, 2.6); u += (np.exp(-sum((F.g[j] - c[j]) ** 2 for j in range(3)) / 0.014) * k * 2.6)[None] * d[:, None, None, None]
    F.u = u.astype(np.float32); D, V, E = [], [], []; dt = 0.018; f0 = lambda: blobs(np.random.default_rng(7), F.M, C, r, 9, 0.5)
    for f in range(N):
        for _ in range(2): h = np.clip(f0() * 2.2, 0, 1); F.step(dt, buoy=h * 5.0 * np.exp(-f / 26), vort=8.0 * np.exp(-f / 40), drag=0.3)
        q = f / (N - 1); b = f0(); d = np.clip(b * 2.4, 0, 1); inner = ndi.gaussian_filter(d, n / 26); w = 0.55 * inner + 0.25 * np.clip(b, 0, 1) + 0.38 * rough(np.random.default_rng(9), F.M, 10, 2); fl = np.clip((w - 0.10 - 1.15 * q ** 0.8) * 3.2, 0, 1) * d; dd = d * np.exp(-1.1 * q) * (0.25 + 0.75 * np.clip(q * 5, 0, 1)); dd = np.clip(dd - 0.15 * q * rough(np.random.default_rng(6), F.M, 13, 2), 0, None); D.append(dd.astype(np.float16)); E.append((fl * 2.0).astype(np.float16)); V.append(np.moveaxis(F.u[:, ::2, ::2, ::2], 0, -1).astype(np.float16)); tick('fireball', f)
    save('fireball', density=D, flame=E, velocity=V)

def flame(_):
    n = 256; over = 16; dx = 2.0 / n; rng = np.random.default_rng(17); i = np.stack(np.meshgrid(np.arange(n), np.arange(n), indexing='ij')).astype(np.float32); X, Z = (i + 0.5) * dx; X -= 1; u = np.zeros((2, n, n), np.float32); Y = np.zeros((n, n), np.float32); k = np.meshgrid(np.sin(2 * np.pi * sf.fftfreq(n)), np.sin(2 * np.pi * sf.rfftfreq(n)), indexing='ij'); k2 = k[0] ** 2 + k[1] ** 2; k2[k2 < 1e-9] = 1; EM, VV = [], []; dt = 1 / 30 / 5; lick = [(rng.uniform(1.1, 3.6), rng.random() * 6.28) for _ in range(5)]; cx = np.linspace(-0.33, 0.33, 5)
    sponge = np.clip((2.0 - Z) / 0.25, 0, 1) * np.clip((1 - np.abs(X)) / 0.2, 0, 1)
    for f in range(-50, N + over):
        for s in range(5):
            t = (f * 5 + s) * dt; B = i - u * (dt / dx); Y = ndi.map_coordinates(Y, B, order=3, mode='constant', prefilter=True).clip(0, 1.05).astype(np.float32); u = np.stack([ndi.map_coordinates(c, B, order=1, mode='nearest') for c in u])
            src = np.zeros_like(Y); 
            for j in range(5): a = 0.55 + 0.45 * np.sin(lick[j][0] * 6.28 * t + lick[j][1]); w = 0.11 * (1.25 - abs(cx[j]) * 1.6); src = np.maximum(src, np.exp(-((X - cx[j] - 0.03 * np.sin(5 * t + j)) / w) ** 2 - ((Z - 0.10) / 0.045) ** 2) * (0.55 + 0.6 * a) * (1.15 - abs(cx[j]) * 1.5))
            Y = np.maximum(Y, np.clip(src * 1.5, 0, 1)); T = np.clip(Y * 1.5, 0, 1); Y = np.clip(Y - dt * (1.35 + 1.0 * (1 - Y)), 0, None); u[1] += dt * 15.5 * T ** 0.8; u[1] += src * dt * 9; co = 1.9 * np.exp(-(X / 0.42) ** 2) * np.clip(Z / 0.5, 0, 1); u[1] += (co - u[1]) * (1 - np.exp(-dt * 3.2)); u[0] += (-X * 1.1 * np.exp(-(Z - 0.25) ** 2 / 0.08) - u[0]) * (1 - np.exp(-dt * 2.4))
            d = lambda a, ax: (np.roll(a, -1, ax) - np.roll(a, 1, ax)) * 0.5 / dx; w = d(u[1], 0) - d(u[0], 1); m = np.abs(w); g = np.stack([d(m, 0), d(m, 1)]); g /= np.sqrt((g ** 2).sum(0)) + 1e-3; c = np.stack([g[1] * w, -g[0] * w]); u += dt * 5.0 * dx * c; u *= sponge
            FF = [sf.rfft2(c) for c in u]; dv = (k[0] * FF[0] + k[1] * FF[1]) / k2; u = np.stack([sf.irfft2(q - a * dv, s=(n, n)) for a, q in zip(k, FF)]).astype(np.float32)
        if f < 0: continue
        e = np.clip((Y - 0.05) / 0.30, 0, 1); e = e * e * (3 - 2 * e); body = 0.30 + 0.70 * np.clip((Y - 0.1) / 0.75, 0, 1); rim = np.exp(-((Y - 0.30) / 0.16) ** 2) * 0.35; EM.append((e * (body + rim) * np.clip((Z - 0.03) / 0.14, 0, 1)).astype(np.float32)); VV.append(np.moveaxis(u, 0, -1).copy()); tick('flame', f)
    for q in range(over): w = (q + 0.5) / over; w = w * w * (3 - 2 * w); EM[q] = EM[q] * w + EM[N + q] * (1 - w); VV[q] = VV[q] * w + VV[N + q] * (1 - w)
    save('flame', em2=EM[:N], vel2=VV[:N])

T0 = time.time()
def tick(s, f):
    if f % 16 == 0: print(s, f, '%.0f s' % (time.time() - T0), flush=True)
def save(name, **k): np.savez(os.path.join(OUT, name + '.npz'), **{a: np.stack(b) for a, b in k.items()}); print('wrote', name, '%.0f s' % (time.time() - T0), flush=True)
for w in what: globals()[w](NN)
