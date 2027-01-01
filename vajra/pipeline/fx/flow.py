# The two books that need no solver:  python3 pipeline/fx/flow.py <sim dir> [wisp splash]
#   wisp    smoke drawn out by a divergence-free noise flow. The density is looked up through the inverse flow map, so filaments stay as sharp at the end as they were at the start.
#   splash  water thrown up: sheets that tear into threads and drops, every drop on its own ballistic path, with the fine spray that hangs behind.
import numpy as np, sys, os
from scipy import ndimage as ndi
OUT = sys.argv[1]; what = sys.argv[2:] or ['wisp', 'splash']; N = 64; os.makedirs(OUT, exist_ok=True)

def curl(X, t, rng, scale, amp, K=7):
    """Sum of K divergence-free waves: each moves at right angles to its own wave vector."""
    V = np.zeros_like(X)
    for _ in range(K):
        k = rng.normal(size=3); k /= np.linalg.norm(k); a = np.cross(k, rng.normal(size=3)); a /= np.linalg.norm(a) + 1e-9; w = scale * (0.7 + 0.6 * rng.random()); ph = rng.random() * 6.28 + t * (rng.random() - 0.5) * 2.5
        V += (amp / np.sqrt(K) * np.sin(w * (X @ k) + ph))[..., None] * a
    return V

def wisp(n=80):
    g = (np.stack(np.meshgrid(*[np.arange(n)] * 3, indexing='ij'), -1).astype(np.float32) + 0.5) / n * 2 - 1; M = g.copy(); rng0 = np.random.default_rng(5); C = rng0.normal(size=(7, 3)) * np.array([0.20, 0.20, 0.17]); D, V = [], []; h = 0.035; ph = rng0.random((6, 3)) * 6.28; kk = rng0.normal(size=(6, 3)) * 7
    def dens(P):
        d = sum(np.exp(-((P - c) ** 2 * np.array([1, 1, 1.6])).sum(-1) / (0.115 + 0.02 * i) ** 2) for i, c in enumerate(C)); m = sum(np.sin(P @ kk[i] + ph[i, 0]) for i in range(6)) / 2.6; return np.clip(d * (0.75 + 0.5 * m), 0, 1.5)
    for f in range(N):
        for s in range(3):
            t = f * 3 * h / 3 + s * h / 3; u = f / N; k = np.exp(-1.4 * u); v = curl(g, t, np.random.default_rng(11), 3.1, 0.95 * k) + curl(g, t, np.random.default_rng(12), 7.5, 0.60 * k) + curl(g, t * 1.5, np.random.default_rng(13), 16.0, 0.26 * k) + g * (0.55 * np.exp(-3 * u) + 0.10); v[..., 2] += 0.05
            edge = np.clip((1.0 - np.linalg.norm(g, axis=-1)) * 4, 0, 1)[..., None]; v *= edge; dt = h * 0.9; B = (g - v * dt + 1) * 0.5 * n - 0.5; M = np.stack([ndi.map_coordinates(M[..., c], np.moveaxis(B, -1, 0), order=1, mode='nearest') for c in range(3)], -1)
        d = dens(M); u = f / (N - 1); d = np.clip(d - 0.30 * u ** 1.5, 0, None) * (1 - 0.72 * u) * (1 - np.clip((u - 0.75) / 0.25, 0, 1) ** 2); D.append(ndi.gaussian_filter(d, 0.5).astype(np.float16)); q = v[::2, ::2, ::2]; V.append(q.astype(np.float16))
        if f % 16 == 0: print('wisp', f, flush=True)
    np.savez(os.path.join(OUT, 'wisp.npz'), density=np.stack(D), velocity=np.stack(V))

def splash(n=112):
    rng = np.random.default_rng(3); D, SP, VV = [], [], []; J = 46; P, U, R, B = [], [], [], []
    for j in range(J):   # fingers of the crown: threads that stretch and bead
        a = j / J * 6.283 + rng.normal() * 0.06; el = np.radians(rng.uniform(52, 80)); s = rng.uniform(2.3, 4.7) * (1.12 if j % 5 == 0 else 1); m = rng.integers(16, 42); q = np.sort(rng.random(m)) ** 0.7
        sp = s * (0.35 + 0.65 * q); d = np.stack([np.cos(a + rng.normal(size=m) * 0.05) * np.cos(el), np.sin(a + rng.normal(size=m) * 0.05) * np.cos(el), np.full(m, np.sin(el))], -1); U.append(d * sp[:, None] + rng.normal(size=(m, 3)) * 0.05); P.append(np.stack([np.cos(a) * 0.10 + 0 * q, np.sin(a) * 0.10 + 0 * q, 0 * q], -1)); R.append(rng.gamma(2.2, 0.35, m).clip(0.35, 2.4)); B.append(rng.random(m) * 0.05)
    m = 5200; a = rng.random(m) * 6.283; el = np.radians(rng.uniform(45, 88, m)); s = rng.gamma(5, 0.52, m).clip(0, 5.0); U.append(np.stack([np.cos(a) * np.cos(el), np.sin(a) * np.cos(el), np.sin(el)], -1) * s[:, None]); P.append(np.stack([np.cos(a) * 0.08, np.sin(a) * 0.08, 0 * a], -1)); R.append(rng.gamma(1.4, 0.16, m).clip(0.05, 0.6)); B.append(rng.random(m) * 0.10)
    P, U, R, B = map(np.concatenate, (P, U, R, B)); small = np.exp(-R * 2.2); T = 1.05
    for f in range(N):
        t = (f + 0.6) / N * T - B; ok = t > 0; tt = np.maximum(t, 0); kd = 0.25 + 2.6 * small; e = (1 - np.exp(-kd * tt)) / kd; x = P + U * e[:, None]; x[:, 2] += -9.81 * (tt - e) / kd; v = U * np.exp(-kd * tt)[:, None]; v[:, 2] -= 9.81 * (1 - np.exp(-kd * tt)) / kd
        ok &= (x[:, 2] > -0.02) & (np.abs(x[:, :2]).max(1) < 0.97) & (x[:, 2] < 1.95); g = (x[ok] * np.array([1, 1, 1]) + np.array([1, 1, 0.06])) * 0.5 * n - 0.5; w = R[ok] ** 1.6; vv = v[ok]; d = np.zeros((n,) * 3, np.float32); dv = np.zeros((n // 4,) * 3 + (4,), np.float32); i0 = np.floor(g).astype(int); fr = g - i0
        for c in range(8): o = np.array([c & 1, c >> 1 & 1, c >> 2]); i = i0 + o; k = np.prod(np.where(o, fr, 1 - fr), 1) * w; z = np.all((i >= 0) & (i < n), 1); np.add.at(d, tuple(i[z].T), k[z]); 
        q = np.clip((g / 4).astype(int), 0, n // 4 - 1); np.add.at(dv, tuple(q.T), np.concatenate([vv * w[:, None], w[:, None]], 1)); sheet = ndi.gaussian_filter(d, 1.5) * 5 * np.exp(-f / 9); mist = ndi.gaussian_filter(d, 3.4) * 1.7 * min(1, f / 12); fade = 1 - np.clip((f - 50) / 14, 0, 1); dd = (ndi.gaussian_filter(d, 0.62) * 2.6 + sheet + mist) * fade
        D.append(dd.astype(np.float16)); SP.append((np.clip(ndi.gaussian_filter(d, 0.5) - 0.28, 0, 1.5) * fade).astype(np.float16)); b = ndi.gaussian_filter(dv, [1.2] * 3 + [0]); VV.append((b[..., :3] / np.maximum(b[..., 3:], 1e-6)).astype(np.float16))
        if f % 16 == 0: print('splash', f, '%.2f' % dd.max(), flush=True)
    np.savez(os.path.join(OUT, 'splash.npz'), density=np.stack(D), spark=np.stack(SP), velocity=np.stack(VV))

for w in what: globals()[w]()
