"""Torn cloth: a grid of sun-rotted cotton, ripped first, then dropped on the body (position based dynamics against the sculpt's distance field).
A sheet is P (ny, nx, 3), its flat coordinates st in metres, and the cells that are left."""
import numpy as np, math
from numba import njit
from clay import fbm_arr, ss, F
@njit(fastmath=True, cache=True)
def _smp(D, n, x, y, z):
    x = min(max(x, 0.), n[0] - 1.001); y = min(max(y, 0.), n[1] - 1.001); z = min(max(z, 0.), n[2] - 1.001); i, j, k = int(x), int(y), int(z); a, b, c = x - i, y - j, z - k
    return ((D[i, j, k] * (1 - c) + D[i, j, k + 1] * c) * (1 - b) + (D[i, j + 1, k] * (1 - c) + D[i, j + 1, k + 1] * c) * b) * (1 - a) + ((D[i + 1, j, k] * (1 - c) + D[i + 1, j, k + 1] * c) * (1 - b) + (D[i + 1, j + 1, k] * (1 - c) + D[i + 1, j + 1, k + 1] * c) * b) * a
@njit(fastmath=True, cache=True)
def _sim(P, pin, C, L, K, D, lo, h, steps, its, dt, thick, fric, damp, wind):
    n = D.shape; m = len(P); V = np.zeros_like(P); Q = P.copy()
    for s in range(steps):
        gust = math.sin(s * .11) * .5 + .5
        for i in range(m):
            for a in range(3): Q[i, a] = P[i, a]
            if pin[i] >= 1: continue
            V[i, 1] -= 9.8 * dt
            for a in range(3): V[i, a] = (V[i, a] + wind[a] * gust * dt) * damp; P[i, a] += V[i, a] * dt
        for it in range(its):
            for c in range(len(C)):
                a, b = C[c, 0], C[c, 1]; wa, wb = 1. - pin[a], 1. - pin[b]
                if wa + wb <= 0: continue
                dx, dy, dz = P[b, 0] - P[a, 0], P[b, 1] - P[a, 1], P[b, 2] - P[a, 2]; l = math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9; e = (l - L[c]) / l * K[c] / (wa + wb)
                if K[c] < .5 and l > L[c]: e *= .2                                                      # bending resists folding, not unfolding
                P[a, 0] += dx * e * wa; P[a, 1] += dy * e * wa; P[a, 2] += dz * e * wa; P[b, 0] -= dx * e * wb; P[b, 1] -= dy * e * wb; P[b, 2] -= dz * e * wb
            if it % 3 == 2 or it == its - 1:
                for i in range(m):
                    if pin[i] >= 1: continue
                    x, y, z = (P[i, 0] - lo[0]) / h, (P[i, 1] - lo[1]) / h, (P[i, 2] - lo[2]) / h
                    if x < 1 or y < 1 or z < 1 or x > n[0] - 2 or y > n[1] - 2 or z > n[2] - 2: continue
                    d = _smp(D, n, x, y, z) - thick
                    if d >= 0: continue
                    gx, gy, gz = _smp(D, n, x + 1, y, z) - _smp(D, n, x - 1, y, z), _smp(D, n, x, y + 1, z) - _smp(D, n, x, y - 1, z), _smp(D, n, x, y, z + 1) - _smp(D, n, x, y, z - 1); g = math.sqrt(gx * gx + gy * gy + gz * gz) + 1e-9; d = max(d, -.01)
                    P[i, 0] -= gx / g * d; P[i, 1] -= gy / g * d; P[i, 2] -= gz / g * d
                    for a in range(3): P[i, a] += (Q[i, a] - P[i, a]) * fric * min(1., -d / .002) * .5
        for i in range(m):
            for a in range(3): V[i, a] = (P[i, a] - Q[i, a]) / dt
    return P
def drape(P, st, keep, vol, pin=None, steps=240, its=14, dt=1 / 90, thick=.004, fric=.35, damp=.985, bend=.12, wind=(0, 0, 0)):
    """P (ny, nx, 3) start, st (ny, nx, 2) flat metres, keep (ny-1, nx-1) cells"""
    ny, nx = P.shape[:2]; ix = np.arange(ny * nx).reshape(ny, nx); C = []; K = []; f = lambda a, b, k: (C.append(np.stack([a.ravel(), b.ravel()], 1)), K.append(np.full(a.size, k)))
    kh = np.zeros((ny, nx - 1), bool); kh[:-1] |= keep; kh[1:] |= keep; kv = np.zeros((ny - 1, nx), bool); kv[:, :-1] |= keep; kv[:, 1:] |= keep; f(ix[:, :-1][kh], ix[:, 1:][kh], .95); f(ix[:-1][kv], ix[1:][kv], .95); f(ix[:-1, :-1][keep], ix[1:, 1:][keep], .55); f(ix[:-1, 1:][keep], ix[1:, :-1][keep], .55)
    b = kh[:, :-1] & kh[:, 1:]; f(ix[:, :-2][b], ix[:, 2:][b], bend); b = kv[:-1] & kv[1:]; f(ix[:-2][b], ix[2:][b], bend); C = np.concatenate(C); K = np.concatenate(K); s = st.reshape(-1, 2); L = np.linalg.norm(s[C[:, 0]] - s[C[:, 1]], axis=1); o = np.random.default_rng(1).permutation(len(C)); pn = np.zeros(ny * nx) if pin is None else pin.ravel().astype(float)
    return _sim(P.reshape(-1, 3).astype('f8').copy(), pn, C[o], L[o], K[o], vol.D, np.asarray(vol.lo, 'f8'), float(vol.h), steps, its, dt, thick, fric, damp, np.array(wind, 'f8')).reshape(P.shape)
def normals(P):
    a = np.gradient(P, axis=1); b = np.gradient(P, axis=0); n = np.cross(a, b); return n / np.maximum(1e-9, np.linalg.norm(n, axis=2, keepdims=True))
def smooth(P, keep, it=2, pin=None):
    """Relax jitter without shrinking away from torn borders."""
    for _ in range(it): Q = P.copy(); Q[1:-1, 1:-1] = P[1:-1, 1:-1] * .5 + (P[:-2, 1:-1] + P[2:, 1:-1] + P[1:-1, :-2] + P[1:-1, 2:]) * .125; full = np.zeros(P.shape[:2], bool); full[1:-1, 1:-1] = keep[:-1, :-1] & keep[1:, :-1] & keep[:-1, 1:] & keep[1:, 1:]; P = np.where(full[..., None], Q, P)
    return P
