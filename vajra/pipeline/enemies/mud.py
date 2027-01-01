"""Dried mud: plates on a body, cracked in two generations as real mud is. First-generation sites split the skin into plates; second-generation sites split each plate, and their cracks stop at
the first ones (T-junctions). Every voxel near the skin learns its plate and how far the nearest crack lies, in metres. Plates are then offset, tilted, curled at the rim, and some are gone.
Works on any sub-box of the figure, so the same sculpt can be evaluated coarse as a whole or fine in tiles."""
import numpy as np, math
from numba import njit, prange
from clay import F, vn, fbm, Vol
@njit(fastmath=True, inline='always')
def hsh(a, b, s):
    n = (a * 374761393 + b * 668265263 + s * 1274126177) & 0xffffffff; n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff; n = ((n ^ (n >> 15)) * 2246822519) & 0xffffffff
    return ((n ^ (n >> 16)) & 0xffff) / 65535.0
@njit(fastmath=True, inline='always')
def _near(S, cand, nc, x, y, z, own, par):
    """nearest site (of parent own if own >= 0), distance to the nearest bisector, the site across it"""
    b1 = 1e9; w = -1
    for q in range(nc):
        s = cand[q]
        if own >= 0 and par[s] != own: continue
        e = (S[s, 0] - x) ** 2 + (S[s, 1] - y) ** 2 + (S[s, 2] - z) ** 2
        if e < b1: b1 = e; w = s
    best = 1e3; o = w
    if w >= 0:
        for q in range(nc):
            s = cand[q]
            if s == w or (own >= 0 and par[s] != own): continue
            ax, ay, az = S[s, 0] - S[w, 0], S[s, 1] - S[w, 1], S[s, 2] - S[w, 2]; L = math.sqrt(ax * ax + ay * ay + az * az) + 1e-9
            e = ((S[s, 0] + S[w, 0]) * .5 - x) * ax / L + ((S[s, 1] + S[w, 1]) * .5 - y) * ay / L + ((S[s, 2] + S[w, 2]) * .5 - z) * az / L
            if e < best: best = e; o = s
    return w, best, o
@njit(fastmath=True, inline='always')
def _cull(S, cx, cy, cz, rb, cand, dc, extra):
    d1 = 1e9; d2 = 1e9; m = len(S)
    for s in range(m):
        d = math.sqrt((S[s, 0] - cx) ** 2 + (S[s, 1] - cy) ** 2 + (S[s, 2] - cz) ** 2); dc[s] = d
        if d < d1: d2 = d1; d1 = d
        elif d < d2: d2 = d
    nc = 0; lim = d2 + 2 * rb + extra
    for s in range(m):
        if dc[s] < lim: cand[nc] = s; nc += 1
    return nc
@njit(parallel=True, fastmath=True, cache=True)
def _plates(D, lo, h, far_in, far_out, A, B, par, warp, wf, seed, C1, I1, J1, C2, I2, J2):
    n = D.shape; K = 10; nb = (n[0] // K + 1, n[1] // K + 1, n[2] // K + 1); rb = K * h * .5 * 1.7321 + warp * 1.6
    for bi in prange(nb[0]):
        ca = np.empty(len(A), np.int64); da = np.empty(len(A), np.float64); cb = np.empty(len(B), np.int64); db = np.empty(len(B), np.float64)
        for bj in range(nb[1]):
            for bk in range(nb[2]):
                i0, j0, k0 = bi * K, bj * K, bk * K; i1, j1, k1 = min(n[0], i0 + K), min(n[1], j0 + K), min(n[2], k0 + K); any_ = False
                for i in range(i0, i1):
                    for j in range(j0, j1):
                        for k in range(k0, k1):
                            if far_in < D[i, j, k] < far_out: any_ = True; break
                        if any_: break
                    if any_: break
                if not any_: continue
                cx, cy, cz = lo[0] + (i0 + K * .5) * h, lo[1] + (j0 + K * .5) * h, lo[2] + (k0 + K * .5) * h; na = _cull(A, cx, cy, cz, rb, ca, da, .012); nbb = _cull(B, cx, cy, cz, rb, cb, db, .050)
                for i in range(i0, i1):
                    for j in range(j0, j1):
                        for k in range(k0, k1):
                            if not (far_in < D[i, j, k] < far_out): continue
                            x, y, z = lo[0] + i * h, lo[1] + j * h, lo[2] + k * h; a = b = c = 0.0; f = wf; g = warp
                            for q in range(3): a += g * vn(x * f, y * f, z * f, seed + q); b += g * vn(x * f, y * f, z * f, seed + 7 + q); c += g * vn(x * f, y * f, z * f, seed + 13 + q); f *= 2.6; g *= .45
                            x += a; y += b; z += c; w, d, o = _near(A, ca, na, x, y, z, -1, par); C1[i, j, k] = d; I1[i, j, k] = w; J1[i, j, k] = o; w2, d2, o2 = _near(B, cb, nbb, x + b * .5, y + c * .5, z + a * .5, w, par); C2[i, j, k] = d2; I2[i, j, k] = w2; J2[i, j, k] = o2
def plates(v, A, B, par, warp=.006, wf=24., seed=1, inner=.05, outer=.03):
    """-> C1, I1, J1, C2, I2, J2 on the grid of v (v.D: smooth skin)"""
    f = lambda q: np.full(v.n, q, F); i = lambda: np.full(v.n, -1, np.int16); r = (f(1.), i(), i(), f(1.), i(), i()); _plates(v.D, v.lo, v.h, -inner, outer, np.asarray(A, 'f8'), np.asarray(B, 'f8'), np.asarray(par, 'i8'), warp, wf, seed, *r); return r
def spread(P, size, seed=0):
    """Poisson-disc picks from dense surface points P, each with its own spacing."""
    from scipy.spatial import cKDTree
    o = np.random.default_rng(seed).permutation(len(P)); t = cKDTree(P); dead = np.zeros(len(P), bool); pick = []
    for i in o:
        if dead[i]: continue
        pick.append(i); dead[t.query_ball_point(P[i], size[i])] = True
    return np.array(pick)
@njit(parallel=True, fastmath=True, cache=True)
def _mud(D, S, lo, h, C1, I1, J1, C2, I2, J2, A, N, T, sc, gone, B, T2, gone2, lift, tilt, curl, clen, wlo, whi, pwide, wide, depth, core, seed, low, maskw, rough):
    n = D.shape
    for i in prange(n[0]):
        for j in range(n[1]):
            for k in range(n[2]):
                s = I1[i, j, k]
                if s < 0: continue
                x, y, z = lo[0] + i * h, lo[1] + j * h, lo[2] + k * h; d = D[i, j, k]; sm = S[i, j, k]; c = C1[i, j, k]; o = J1[i, j, k]; a, b = (s, o) if s < o else (o, s); m = maskw[i, j, k] if maskw.size > 1 else 1.0; q1 = sc[s]; s2 = I2[i, j, k]; c2 = C2[i, j, k]; o2 = J2[i, j, k]
                # every plate sits at its own height and angle; its rim has curled as it dried
                e = ((hsh(s, 1, seed) * 2 - 1) * lift + curl * max(0.0, 1 - c / (clen * q1)) ** 2 * (.3 + .7 * hsh(s, 5, seed))) * q1 * m + ((x - A[s, 0]) * T[s, 0] + (y - A[s, 1]) * T[s, 1] + (z - A[s, 2]) * T[s, 2]) * tilt * m
                has2 = 0.0
                if s2 >= 0 and o2 != s2:
                    p, r = (s2, o2) if s2 < o2 else (o2, s2); has2 = 1.0 if hsh(p, r, seed + 31) < .78 else 0.0; e += (((x - B[s2, 0]) * T2[s2, 0] + (y - B[s2, 1]) * T2[s2, 1] + (z - B[s2, 2]) * T2[s2, 2]) * tilt * .8 + (hsh(s2, 3, seed) * 2 - 1) * lift * .35 * q1) * m
                    e += has2 * curl * .45 * q1 * m * max(0.0, 1 - c2 / (clen * .6 * q1)) ** 2
                e += rough * (fbm(x * 55, y * 55, z * 55, 2, seed + 71)) * (.4 + .6 * m)
                d = d - e; sk = sm - e; n1 = vn(x * 70, y * 70, z * 70, seed + 11); hw = hsh(a, b, seed + 2); w = wlo + (whi - wlo) * hsh(a, b, seed + 4); dp = depth * (.6 + .4 * hsh(a, b, seed + 9)); big = hw < pwide
                if big: w = wide * (.55 + .6 * hsh(a, b, seed + 6)); dp = depth * 1.5
                w = w * (1 + .6 * n1) * .5 * (.35 + .65 * m)
                if low and not big: w = -1.0
                if gone[s] or (s2 >= 0 and gone2[s2]):
                    cz = core * q1 * (1 + .35 * vn(x * 38, y * 38, z * 38, seed + 21) + .2 * vn(x * 120, y * 120, z * 120, seed + 23)); cc = c if gone[s] else min(c, c2)
                    d = max(d, min(cc - .3 * max(w, 0.0), sm + cz))
                else:
                    if w > 0: d = max(d, min(w + .0007 * max(0.0, 1 + sk / .003) - c, sm + dp + .3 * c))
                    if has2 > 0 and not low:
                        w = (.0005 + .0013 * hsh(p, r, seed + 33)) * (1 + .7 * n1) * (.45 + .55 * m); d = max(d, min(w + .0005 * max(0.0, 1 + sk / .0025) - c2, sm + dp * .55 + .4 * c2))
                D[i, j, k] = d
def mud(v, S, CIJ, Z, lift=.0015, tilt=.05, curl=.002, clen=.012, w=(.0012, .003), pwide=.14, wide=.007, depth=.009, core=.011, seed=3, low=False, mask=None, rough=.0012):
    """v: volume to carve (starts as the smooth skin), S: smooth skin volume, Z: sites file (A, N, size, gone, B, N2, par, gone2)"""
    rng = np.random.default_rng(seed)
    def tan(nr): t = rng.normal(size=nr.shape); t -= nr * (t * nr).sum(1, keepdims=True); t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-9; return t * rng.random((len(t), 1)) ** .7
    _mud(v.D, S, v.lo, v.h, *CIJ, Z['A'].astype('f8'), Z['N'].astype('f8'), tan(Z['N'].astype('f8')), Z['size'].astype('f8'), Z['gone'], Z['B'].astype('f8'), tan(Z['N2'].astype('f8')), Z['gone2'], lift, tilt, curl, clen, w[0], w[1], pwide, wide, depth, core, seed, low, mask if mask is not None else np.zeros((1, 1, 1), F), rough); return v
def sites(path, v, size, pgone, pgone2, seed=5, ratio=.46, ref=.05):
    """Sample the skin of v, choose both generations of plates and which are lost, save."""
    from skimage.measure import marching_cubes; from scipy.spatial import cKDTree
    V, Fa, _, _ = marching_cubes(v.D, 0., spacing=(v.h,) * 3); V = V + v.lo; rng = np.random.default_rng(seed); P = V[rng.permutation(len(V))[:90000]] + rng.normal(size=(min(90000, len(V)), 3)) * .001; N = v.normal(P, 3); P = P - N * v.at(P)[:, None]; sz = size(P); i = spread(P, sz, seed + 6); j = spread(P, sz * ratio, seed + 7); A, B = P[i], P[j]; _, par = cKDTree(A).query(B)
    r = np.random.default_rng(seed + 18); gone = r.random(len(i)) < pgone(A); gone2 = r.random(len(j)) < pgone2(B); np.savez(path, A=A, N=N[i], size=sz[i] / ref, gone=gone, B=B, N2=N[j], par=par, gone2=gone2, V=V.astype(F), Fa=Fa, P=P.astype(F), PN=N.astype(F)); print('plates', len(i), 'lost', int(gone.sum()), 'shards', len(j), 'lost', int(gone2.sum()), flush=True)

def even(V, W, r):
    """Weights of a stiff thing worn on a joint: each point takes the mean of its neighbours, so plate, rope and slab bend as one."""
    from scipy.spatial import cKDTree
    k = np.unique(np.round(V / (r / 5)).astype(int), axis=0, return_index=True)[1]; t = cKDTree(V[k]); d, i = t.query(V, k=min(len(k), 220)); w = np.exp(-.5 * (d / r) ** 2); w /= w.sum(1, keepdims=True); return np.einsum('ij,ijk->ik', w, W[k][i])
