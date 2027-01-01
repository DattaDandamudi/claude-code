"""The head's skin: seeds of every scale and shield, and the layered relief on a dense mesh (about 3 M triangles).    python skin.py
Reads form.npz, hide.py's lattice, writes high.npz: V N F and per-vertex data for the painter."""
import os, sys, math, time, numpy as np
from numba import njit, prange
from clay import *
from clay import _h3
import form as fm
from form import SW, ST, SC, SB, JW, JB, JT, EYE, ER, HINGE, RJ, jaw_pose, jaw_shut, ry, curve
import hide as hd
from scipy.spatial import cKDTree
OUT = fm.OUT; T0 = time.time()
def log(*a): print(f'{time.time() - T0:6.1f}', *a, flush=True)


# ---------------------------------------------------------------------------------------------------- noise and scans in space
@njit(parallel=True, fastmath=True, cache=True)
def crack3(P, size, warp, seed):
    """Distance in metres to the joints of a block broken into cells of about `size`."""
    r = np.empty(len(P), np.float32)
    for i in prange(len(P)):
        x, y, z = P[i, 0] / size, P[i, 1] / size, P[i, 2] / size; w = warp; f = 2.1
        x += w * fbm(x * f, y * f, z * f, 3, seed + 3); y += w * fbm(x * f + 7, y * f, z * f, 3, seed + 4); z += w * fbm(x * f, y * f + 5, z * f, 3, seed + 5); a, b, c = int(math.floor(x)), int(math.floor(y)), int(math.floor(z)); d1 = 1e9; d2 = 1e9
        for p in range(a - 1, a + 2):
            for q in range(b - 1, b + 2):
                for s in range(c - 1, c + 2):
                    u = p + _h3(p, q, s, seed) - x; v = q + _h3(p, q, s, seed + 1) - y; t = s + _h3(p, q, s, seed + 2) - z; d = math.sqrt(u * u + v * v + t * t)
                    if d < d1: d2 = d1; d1 = d
                    elif d < d2: d2 = d
        r[i] = (d2 - d1) * .5 * size
    return r
@njit(fastmath=True)
def _bil(T, x, y, c):
    n = T.shape[0]; x = (x - math.floor(x)) * n; y = (y - math.floor(y)) * n; p = int(x); q = int(y); x -= p; y -= q; p %= n; q %= n; p1 = (p + 1) % n; q1 = (q + 1) % n
    return (T[q, p, c] * (1 - x) + T[q, p1, c] * x) * (1 - y) + (T[q1, p, c] * (1 - x) + T[q1, p1, c] * x) * y
@njit(parallel=True, fastmath=True, cache=True)
def tri(P, N, T, tile):
    """Triplanar read of a scan."""
    k = T.shape[2]; R = np.empty((len(P), k), np.float32)
    for i in prange(len(P)):
        a = abs(N[i, 0]) ** 4; b = abs(N[i, 1]) ** 4; c = abs(N[i, 2]) ** 4; s = a + b + c + 1e-9; x, y, z = P[i, 0] / tile, P[i, 1] / tile, P[i, 2] / tile
        for j in range(k): R[i, j] = ((a * _bil(T, z, -y, j) if a > .02 * s else 0.) + (b * _bil(T, x, z, j) if b > .02 * s else 0.) + (c * _bil(T, x + .37, -y, j) if c > .02 * s else 0.)) / s
    return R
@njit(parallel=True, fastmath=True, cache=True)
def slab_read(X, Y, r1, r2, r3, r4, T, tile):
    """Every scale is its own piece of the cliff."""
    k = T.shape[2]; R = np.empty((len(X), k), np.float32)
    for i in prange(len(X)):
        a = math.floor(r1[i] * 4) * 1.5707963 + (r2[i] - .5) * .7; ca, sa = math.cos(a), math.sin(a); x, y = (ca * X[i] - sa * Y[i]) / tile + r3[i] * 7.1, (sa * X[i] + ca * Y[i]) / tile + r4[i] * 5.3
        for j in range(k): R[i, j] = _bil(T, x, y, j)
    return R


# ---------------------------------------------------------------------------------------------------- the lattice shared with the hide
def half_girth():
    """Arc length of half a section of the shut head, back to belly, against z: also the neck's."""
    z = np.linspace(-12, 9.2, 400); L = np.array([arc(v)[1][-1] if v > -1 else 0 for v in z]); L0 = float(np.interp(0, z, L)); n = z < 0; u = ss(-NECK, 0, z[n]); L[n] = hd.HALF + (L0 - hd.HALF) * u; return z, L / hd.HALF
NECK = 8.
def arc(z, n=181):
    """Half section of the shut head at z: points (x, y) from the spine round to the belly, and arc length."""
    a = np.linspace(0, math.pi, n); W, Tp, Cn = float(SW(z)), float(ST(z)), float(SC(z)); Wj, B = float(JW(max(z, 0))), float(JB(max(z, 0))); up = a < math.pi / 2; e = 2 / 2.3; x = np.where(up, W, Wj + (W - Wj) * np.clip(1 - (a - math.pi / 2) * 3, 0, 1)) * np.sin(a) ** e; y = Cn + np.where(up, (Tp - Cn), (Cn - B)) * np.sign(np.cos(a)) * np.abs(np.cos(a)) ** e
    return np.stack([x, y], 1), np.concatenate([[0], np.cumsum(np.hypot(np.diff(x), np.diff(y)))])
_Z, _G = None, None
def girth(z):
    global _Z, _G
    if _Z is None: _Z, _G = half_girth(); globals()['_VV'] = np.concatenate([[0], np.cumsum(np.diff(_Z) / (.5 * (_G[1:] + _G[:-1])))]); globals()['_VV'] -= np.interp(-NECK, _Z, _VV)
    return np.interp(z, _Z, _G)
def V_of_z(z): girth(0); return np.interp(z, _Z, _VV)                                                                          # metres along the hide, 0 where the neck piece meets a ring
def z_of_V(v): girth(0); return np.interp(v, _VV, _Z)
def columns():
    cu, cw, x = [0.], [.50], 0.
    while True:
        hw = float(np.interp(x, [0, 1.2, 3.5, 6.2, 7.6], [.52, .47, .41, .40, .46])); x += hw * .92
        if x > hd.BELLY - .18: break
        cu.append(x); cw.append(hw)
    return np.array(cu), np.array(cw)


def seeds(vol, fields):
    """Every scale of the head: position in the shut pose, half length (along the flow), half width, upper or lower jaw, random numbers, kind (0 scale, 1 shield, 2 lip, 3 belly, 4 eye ring)."""
    S = []; g = np.random.default_rng(9); cu, cw = columns(); nc = len(cu)
    def add(p, a, b, low, kind, r=None): S.append((*p, a, b, low, kind, *(r if r is not None else g.random(4))))
    vmax = float(V_of_z(8.9)); f_lip = lambda z: None
    for c in range(nc):                                                                                                       # the same columns and rows as the body, carried on over the skull
        for r in range(-3, int(vmax / hd.ROW) + 1):
            for s in (1, -1):
                if c == 0 and s < 0: continue
                rr = r if s > 0 else r + 6; cc, rk = hd._cell(c, rr, 6, nc, 0); H = lambda k: hd._h(cc, rk, k); off = .5 * (c % 2); u = cu[c] + (H(1) - .5) * .30 * cw[c]; v = (r + off) * hd.ROW + (H(2) - .5) * .22 * hd.ROW; z = float(z_of_V(v))
                if z < -.8 or z > 8.75: continue
                sz = (1 + (H(3) - .5) * .22) * float(girth(z)); P, L = arc(z); q = u / hd.HALF * L[-1]; x, y = np.interp(q, L, P[:, 0]), np.interp(q, L, P[:, 1]); lip = .5 * float(SB(z) + JT(z)) if z > 1.9 else -9; low = y < lip if z > 1.9 else (y < -.75 and z > .9)
                sh = 1 if z < 2 else float(np.interp(z, [2, 4, 7, 9], [1, .92, .84, .8])); add((s * x, y, z), hd.ROW * .5 * sz * sh, cw[c] * sz * sh, low, 0, (H(11), H(12), H(13), H(14)))
    for r in range(-2, 40):                                                                                                   # belly scutes, running out into the throat shields
        z = float(z_of_V((r + .5) * hd.ROW))
        if z < -.8 or z > 2.2: continue
        k4 = r % 12; hb = lambda s: (math.sin((k4 % 6 if k4 % 6 in (0, 5) else k4) * 12.9898 + s * 78.233) * 43758.5453) % 1; gz = float(girth(z)); b = 1.30 * gz * 1.55 * float(np.interp(z, [.4, 2.2], [1, .62])); add((0, float(JB(max(z, 0))), z), hd.ROW * .52 * gz, b, z > .9, 3, (hb(1), hb(2), hb(3), hb(4)))
    S = np.array(S); own = []
    def shield(p, a, b, kind=1, low=0, both=True):
        for s in (1, -1) if both and abs(p[0]) > .02 else (1,):
            if kind == 1 and not low: p = np.array(p) + g.normal(0, 1, 3) * ((.07 if abs(p[0]) > .02 else 0), 0, .11); a, b = a * g.uniform(.82, 1.22), b * g.uniform(.84, 1.2)
            q = np.array(ry(p, s), float); own.append((*q, a, b, low, kind, *g.random(4)))
    # the shields of the snout: cobra order, python weight
    shield((0, .18, 9.24), .30, .44); shield((.27, .84, 8.62), .46, .26); shield((.66, .88, 8.30), .34, .26); shield((1.02, .52, 8.46), .42, .30); shield((.66, .34, 9.02), .26, .26); shield((.33, 1.0, 7.72), .50, .33); shield((.90, .88, 7.62), .46, .29); shield((1.24, .46, 7.66), .40, .30)
    shield((.37, 1.15, 6.72), .54, .37); shield((1.02, 1.0, 6.68), .48, .31); shield((1.36, .48, 6.84), .42, .32); shield((.40, 1.38, 5.66), .56, .41); shield((1.14, 1.18, 5.72), .50, .33); shield((1.52, .54, 5.98), .46, .36); shield((1.60, .68, 5.16), .38, .32); shield((1.34, 1.42, 4.98), .34, .28); shield((0, 1.68, 4.72), .52, .34)
    # lips: one row of tall plates above, one below
    for low, fz, fx, fy, z0, n in ((0, SB, SW, .30, 8.95, 15), (1, JT, JW, -.28, 8.55, 14)):
        z = z0
        for i in range(n): l = .255 + .012 * i; z -= l * (1 if i else .2); x = float(fx(min(z, 9.1))) * (.97 if i else .80); shield((x, float(fz(z)) + fy * (1 + .02 * i), z), l, .33 if not low else .31, 2, low); z -= l
    shield((0, -.66, 8.80), .26, .34, 2, 1)
    for i, (x, z, a, b) in enumerate(((.24, 7.95, .46, .24), (.30, 6.95, .54, .29), (.36, 5.85, .56, .34), (.42, 4.75, .54, .40), (.46, 3.70, .50, .44), (.48, 2.75, .46, .46))): shield((x, float(JB(z)) + .06, z), a, b, 1, 1)
    # around the eye: two rings
    for R, n, a, b in ((.80, 13, .17, .19), (1.14, 15, .22, .24)):
        for i in range(n):
            t = 2 * math.pi * (i + .5 * (R > 1)) / n
            if math.sin(t) > .80 - .5 * (R > 1): continue
            shield((1.80 + .12 * (1 - abs(math.sin(t))), 1.0 + R * .80 * math.sin(t), 4.02 + R * 1.02 * math.cos(t)), a, b, 4)
    own = np.array(own); keep = np.ones(len(S), bool)
    for q in own:
        d = np.abs(S[:, :3] - q[:3]); keep &= ~((np.sqrt(((S[:, :3] - q[:3]) ** 2).sum(1)) < .95 * min(q[3], q[4]) + .42 * S[:, 4]) & (S[:, 5] == q[5]))
    few = g.random(len(S)) < .22; keep &= few | ~(((S[:, 2] > 4.7) & (S[:, 5] == 0)) | ((S[:, 2] > 2.9) & (S[:, 5] == 1)))
    keep &= ~((np.hypot(S[:, 1] - 1.0, S[:, 2] - 4.02) < 1.12) & (S[:, 5] == 0) & (np.abs(S[:, 0]) > 1.2)); S = np.concatenate([S[keep], own]); low = S[:, 5] > 0
    P = S[:, :3].copy(); P[low] = jaw_pose(P[low]); P[~low] = fields['hooded'].cling(P[~low], 14); P[low] = fields['jaw'].cling(P[low], 14); N = np.where(low[:, None], fields['jaw'].normal(P, 1.5), fields['hooded'].normal(P, 1.5)); Q = P.copy(); Q[low] = jaw_shut(P[low]); Nq = N.copy(); Nq[low] = N[low] @ RJ; ok = np.linalg.norm(Q - S[:, :3], axis=1) < .75; log('seeds', len(S), 'kept', int(ok.sum()))
    S = S[ok]; S[:, :3] = Q[ok]; Nq = Nq[ok]; t = np.tile((0, .0, -1.), (len(S), 1)); t[:, 0] += np.sign(S[:, 0]) * .25 * ss(5.5, 3, S[:, 2]) * (S[:, 2] > 2); eye = S[:, 6] == 4; r = S[eye, :3] - ry(EYE, 1) * np.stack([np.sign(S[eye, 0]), np.ones(eye.sum()), np.ones(eye.sum())], 1); r[:, 0] = 0; t[eye] = r / np.linalg.norm(r, axis=1, keepdims=True)
    t -= Nq * (t * Nq).sum(1, keepdims=True); t /= np.linalg.norm(t, axis=1, keepdims=True); b = np.cross(Nq, t); return dict(P=S[:, :3], a=S[:, 3], b=S[:, 4], low=S[:, 5] > 0, kind=S[:, 6].astype(int), r=S[:, 7:11], N=Nq, T=t, B=b)


@njit(parallel=True, fastmath=True, cache=True)
def _cells(Q, Nq, idx, SP, SN, ST_, SB_, Sa, Sb, wob, I, O):
    for i in prange(len(Q)):
        b1 = 1e9; b2 = 1e9; k = 0; ba = 0.; bb = 0.; m1 = 1.; m2 = 1.
        for j in idx[i]:
            dx, dy, dz = Q[i, 0] - SP[j, 0] + wob[i, 0], Q[i, 1] - SP[j, 1] + wob[i, 1], Q[i, 2] - SP[j, 2] + wob[i, 2]; y = (dx * ST_[j, 0] + dy * ST_[j, 1] + dz * ST_[j, 2]) / Sa[j]; x = (dx * SB_[j, 0] + dy * SB_[j, 1] + dz * SB_[j, 2]) / Sb[j]; m = min(Sa[j], Sb[j]); n = (dx * SN[j, 0] + dy * SN[j, 1] + dz * SN[j, 2]) / m; c = Nq[i, 0] * SN[j, 0] + Nq[i, 1] * SN[j, 1] + Nq[i, 2] * SN[j, 2]
            d = math.sqrt(x * x * .90 + y * y * .70 + .42 * abs(x * y) + .35 * n * n) + .5 * max(0., .3 - c)
            if d < b1: b2 = b1; m2 = m1; b1 = d; m1 = m; k = j; ba = y; bb = x
            elif d < b2: b2 = d; m2 = m
        I[i] = k; O[i, 0] = (b2 - b1) * .5 * min(m1, m2 * 1.3) * .95; O[i, 1] = ba; O[i, 2] = bb; O[i, 3] = b1


def coarse(z, k, lo=None):
    v = Vol.__new__(Vol); v.D = np.ascontiguousarray(z[k].astype(F)); v.lo = z['lo'] if lo is None else lo; v.h = float(z['q']); v.n = v.D.shape; return v


NECK = 2.25
def mesh(z):
    from skimage.measure import marching_cubes
    D = z['D']; h = float(z['h']); lo = z['lo']; Z = (lo[2] + np.arange(D.shape[2]) * h).astype(F); xx = lo[0] + np.arange(D.shape[0]) * h; yy = lo[1] + np.arange(D.shape[1]) * h; neck = (np.hypot(xx[:, None], yy[None]) < NECK)[..., None]; D = np.where(neck, np.maximum(D, -Z[None, None]), D).astype(F); D[[0, -1]] = 1; D[:, [0, -1]] = 1; D[..., 0] = 1;    # only the neck is cut: horns, hoods and roots sweep on behind it
    V, Fa, _, _ = marching_cubes(D, 0., spacing=(h,) * 3, allow_degenerate=False); V = V.astype(float) + lo; Fa = Fa[:, ::-1].astype(np.int64) if np.einsum('i,i', V[Fa[:, 0], 0], np.cross(V[Fa[:, 1]] - V[Fa[:, 0]], V[Fa[:, 2]] - V[Fa[:, 0]])[:, 0]) < 0 else Fa.astype(np.int64)
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    n, lab = connected_components(coo_matrix((np.ones(len(Fa) * 2, bool), (np.r_[Fa[:, 0], Fa[:, 1]], np.r_[Fa[:, 1], Fa[:, 2]])), shape=(len(V),) * 2), False); big = np.bincount(lab).argmax(); cap = (np.abs(V[Fa][:, :, 2]) < 1e-5 + 1e-3 * h).all(1) & (np.hypot(V[Fa][:, :, 0], V[Fa][:, :, 1]).max(1) < NECK); Fa = Fa[(lab[Fa[:, 0]] == big) & ~cap]; u, inv = np.unique(Fa, return_inverse=True); V = V[u]; Fa = inv.reshape(-1, 3); log('marching cubes', len(V), len(Fa)); return V, Fa
def adj(Fa, n):
    from scipy.sparse import coo_matrix
    i = np.r_[Fa[:, 0], Fa[:, 1], Fa[:, 2], Fa[:, 1], Fa[:, 2], Fa[:, 0]]; j = np.r_[Fa[:, 1], Fa[:, 2], Fa[:, 0], Fa[:, 0], Fa[:, 1], Fa[:, 2]]; A = coo_matrix((np.ones(len(i), F), (i, j)), shape=(n, n)).tocsr(); A.data[:] = 1; d = np.asarray(A.sum(1)).ravel(); A.data /= np.repeat(d, np.diff(A.indptr)); return A
def smooth(V, A, it, rim, lam=.5, mu=-.53):
    for k in range(it):
        for s in (lam, mu): W = V + s * (A @ V - V); W[rim] = V[rim]; V = W
    return V
def border(Fa):
    E = np.sort(np.concatenate([Fa[:, [0, 1]], Fa[:, [1, 2]], Fa[:, [2, 0]]]), 1); k = E[:, 0] * (Fa.max() + 1) + E[:, 1]; u, c = np.unique(k, return_counts=True); b = u[c == 1]; return np.unique(np.r_[b // (Fa.max() + 1), b % (Fa.max() + 1)])
def split(V, Fa):
    n = len(V); E = np.sort(np.concatenate([Fa[:, [0, 1]], Fa[:, [1, 2]], Fa[:, [2, 0]]]), 1); k = E[:, 0] * n + E[:, 1]; u, inv = np.unique(k, return_inverse=True); M = (V[u // n] + V[u % n]) / 2; m = inv.reshape(3, -1).T + n; a, b, c = Fa.T; ab, bc, ca = m.T; return np.concatenate([V, M]), np.concatenate([np.stack(q, 1) for q in ((a, ab, ca), (ab, b, bc), (ca, bc, c), (ab, bc, ca))])
def normals(V, Fa):
    fn = np.cross(V[Fa[:, 1]] - V[Fa[:, 0]], V[Fa[:, 2]] - V[Fa[:, 0]]); N = np.stack([np.bincount(Fa.ravel(), np.repeat(fn[:, a], 3), len(V)) for a in range(3)], 1); return N / np.maximum(1e-12, np.linalg.norm(N, axis=1, keepdims=True))


def relief(P, N, Q, Nq, w, fld, S, near, hide):
    """Height to add along the normal, and everything the painter wants to know. P sculpted pose, Q shut pose."""
    n = len(P); up = w < .5; A = {}
    bare, browed, horned, hooded, cav = [fld[k].at(P) for k in ('bare', 'browed', 'horned', 'hooded', 'cav')]; inside = ss(.07, .0, cav) * ss(.35, .9, Q[:, 2] + 0 * cav)
    fbo = lambda f, o, s: fbm_arr(P, f, o, s)
    # which part
    hi = ss(.45, .70, P[:, 1]) * up; bol = ss(.01, .05, hooded) * up * near['boulder']; hood = ss(.02, .08, horned) * (1 - bol) * (np.abs(P[:, 0]) > 1.6) * (P[:, 2] < 2.6) * (P[:, 1] > -1.5) * up; horn = ss(.03, .10, browed) * (1 - bol) * (1 - hood) * hi; br = ss(.03, .09, bare) * (1 - horn) * (1 - bol) * (1 - hood) * hi; hz, hr = fld['horns']
    rock = np.clip(horn + br + bol, 0, 1); root = ss(1.35, 1.0, near['root'])
    # cells
    wob = np.stack([fbo(1.6, 3, 5 + a) for a in range(3)], 1) * .09 + np.stack([fbo(9., 2, 15 + a) for a in range(3)], 1) * .016; wob = wob * np.clip(girth(Q[:, 2]), .4, 1)[:, None]; X = Q + np.array([100., 0, 0]) * ((w > .5)[:, None]); _, idx = S['tree'].query(X, 14, workers=3); I = np.empty(n, np.int64); O = np.empty((n, 4), F); _cells(Q, Nq, idx, S['P'], S['N'], S['T'], S['B'], S['a'], S['b'], wob, I, O); e, al, ac, _ = O.T
    r1, r2, r3, r4 = S['r'][I].T.astype(F); kind = S['kind'][I]; sz = np.minimum(S['a'], S['b'])[I].astype(F) / .33; D = Q - S['P'][I]; sx, sy = (D * S['B'][I]).sum(1), (D * S['T'][I]).sum(1); log('cells')
    lipk = (kind == 2); k = np.clip(sz, .35, 1.3); ee = np.maximum(e + fbo(7, 3, 21) * .013 * k + fbo(2.3, 2, 22) * .012 * k, 0); grv = ss(0, .05 * k, ee); lp = ss(0, .10 * k, ee); dome = ss(0, .30 * k, ee); tail = ss(-1., 1., al); m = (kind == 3) | lipk
    h = -.075 * k + grv * .035 * k + lp * (.105 + .03 * r2) * k * (.30 + .85 * tail * (1 - .6 * m)) + dome * .03 * k + (r1 - .5) * .035 * lp * k + ((r2 - .5) * ac * .05 + (r3 - .5) * al * .03) * lp * k * (1 - m) + .045 * k * np.exp(-((al - .62) / .22) ** 2) * lp * (1 - m)
    keel = np.exp(-(ac / .13) ** 2) * ss(1., .55, np.abs(al)) * (.5 + .5 * tail); h += keel * .034 * k * (kind == 0) * (r3 > .25); chip = ss(.50, .62, fbo(1.6, 4, 31) * .5 + .5 + .18 * (r3 - .5)) * ss(.20, .03, e); h -= chip * (.03 + .03 * r1) * grv * k
    h = h * np.where((kind == 1) & up, .58, 1.)
    pit = (lipk & (Q[:, 2] > 5.6) & up) * ss(.42, .20, np.hypot(ac * .62 + .1, al * 1.9)); h -= pit * .06                                                                                                                               # heat pits of a python along the front of the lip
    c1 = crack3(P, 1.05, .30, 5); c2 = crack3(P, .34, .30, 9); wid = .007 + .011 * (fbo(1.7, 3, 45) * .5 + .5); patch = ss(.42, .60, fbo(.8, 2, 46) * .5 + .5); crack = np.maximum(ss(1., .25, c1 / wid) * np.maximum(patch, rock), .8 * ss(1., .25, c2 / wid * 1.5) * np.maximum(r4 > .74, rock * ss(.5, .65, fbo(1.3, 2, 48) * .5 + .5)))
    cliff = hd.scan('marble_cliff_05', 'hgt')[..., None]; worn = hd.scan('worn_rock_natural_01', 'hgt')[..., None]; slab_h = slab_read(sx, sy, r1, r2, r3, r4, cliff, 2.6)[:, 0]; ang = r3 * 6.2832; st = ((np.cos(ang) * sx + np.sin(ang) * sy) * (6 + 6 * r4) + fbo(1.5, 3, 47) * 1.2) % 1; ledge = ss(0, .12, st) * (1 - st); h += (ledge - .4) * .013 * lp * k * (r2 > .5) * (1 - .7 * m) + np.clip(slab_h, -2.5, 2.5) * .0062 * lp * np.where(m, .6, 1.)
    seam = 1 - ss(0, .055 * k, ee); peb = tri(Q, Nq, hd.scan('ganges_river_pebbles', 'hgt')[..., None], 1.)[:, 0]; h += seam * (np.clip(peb, -1, 2) * .009 + .008) * k; log('scales')
    # rock: bedding, blocks, the cliff itself
    jn = fld['jawshut'].at(Q); inside = inside * (1 - (w > .5) * ss(-.16, -.06, jn) * ss(.25, -.1, Nq[:, 1]))
    R1 = tri(P, N, cliff, 2.6)[:, 0]; R2 = tri(P, N, worn, 1.3)[:, 0]; bed = P[:, 1] * 1. - .22 * P[:, 2] + .25 * np.abs(P[:, 0]) + fbo(.7, 3, 61) * .35; s1 = (bed * 2.6 + .3 * fbo(2.2, 2, 62)) % 1; s2 = (bed * 8.5 + .5 * fbo(3, 2, 63)) % 1; block = fbo(1.4, 4, 64)
    hr_ = ss(0, .10, s1) * (1 - s1) * .034 + ss(0, .15, s2) * (1 - s2) * .011 - .02 + np.clip(R1, -2.5, 2.5) * .010 + R2 * .002 + block * .035; hb = np.clip(R1, -2, 2) * .006 + R2 * .003 + fbo(5, 3, 66) * .008
    h = h * (1 - rock) + hr_ * np.clip(horn + br, 0, 1) + hb * bol; h -= crack * np.where(rock > .5, .032, .026)
    h += hood * (-.3 * h)
    # river water has run from his eyes for an age: low ridges of lime down the cheek
    tear = near['tear']; flow = fbm_arr(np.stack([tear[:, 2] * 15, tear[:, 1] * 1.3, tear[:, 2] * 0], 1), 1., 4, 71); tr = ss(1., .55, tear[:, 0] + .35 * fbo(3.2, 4, 72)) * ss(-.30, .30, flow * 1.5 + .55 * (.75 - tear[:, 0])) * (1 - rock); A['tearz'] = ss(1.5, .4, tear[:, 0]) * (1 - rock); A['seamk'] = 1 - .75 * A['tearz']; h = h * (1 - .62 * A['tearz']) * (1 - .30 * tr) + tr * (.016 + .012 * flow + .005 * np.sin(tear[:, 1] * 26 + flow * 6)) * ss(0, .5, tr)
    # wounds: three old gashes across the left cheek and snout, and the branching burn of a thunderbolt on the right
    ga = ss(1., .1, near['gash']) * (1 - inside); h = h * (1 - .5 * ga) - ga * .11 + ss(1.9, 1.2, near['gash']) * ss(.8, 1.2, near['gash']) * .035; bo = ss(1., .2, near['bolt']) * (1 - inside); h -= bo * .05
    # roots and the folds of the lids stay smooth
    lid = np.zeros(n, F)
    for s in (1, -1): c = ry(EYE, s); d = np.linalg.norm((P - c) * (1, 1, .86), axis=1); lid = np.maximum(lid, ss(.80, .62, d)); thin_ = ss(1.02, .70, d) * (P[:, 1] < 1.35); h = h * (1 - thin_) + np.maximum(h, -.012) * thin_ * .8
    wr = np.abs(fbo(9, 3, 81)); h = h * (1 - root) + root * (fbm_arr(P * (3, 3, 3), 9., 3, 82) * .012 - .01 * wr); h = h * (1 - .85 * lid) + lid * (-.016 * wr + .006 * fbo(26, 2, 83))
    # flesh
    fl = fbo(2.2, 4, 91) * .035 + np.abs(fbo(6.5, 3, 92)) * -.022 + fbo(22, 2, 93) * .004; h = h * (1 - inside) + fl * inside
    # the nape is the hide itself, so that the neck piece runs on from it without a line
    nape = ss(1.05, .55, Q[:, 2]) * (1 - inside) * (1 - rock) * (1 - hood) * (1 - root)
    if hide is not None: u, v = hide_uv(Q); h = h * (1 - nape) + sample(hide['H'][..., None], u, v)[:, 0] * girth(Q[:, 2]) * nape
    tip = ss(.0, .0 + 1e-6, Q[:, 2]); A.update(e=ee, al=al, ac=ac, sid=I, sx=sx, sy=sy, k=k, inside=inside, horn=horn, brow=br, boulder=bol, hood=hood, root=root, crack=crack, seam=seam * A.pop('seamk') * (1 - rock) * (1 - inside) * (1 - lid) * (1 - tr), chip=chip, pit=pit, tear=tr, flow=flow, gash=ga, bolt=bo, lid=lid, nape=nape, bed=bed, grv=grv); return h.astype(F), {a: np.asarray(b, F if a != 'sid' else np.int32) for a, b in A.items()}


def hide_uv(Q):
    """Where a point of the shut head lies on the hide sheet: metres round, metres along. The left side reads the other 4 m stretch."""
    z = np.clip(Q[:, 2], -NECK, 3); th = np.arctan2(np.abs(Q[:, 0]), Q[:, 1]); zs = np.linspace(-1, 3, 41); a = np.linspace(0, math.pi, 181); Tb = []
    for v in zs: P, L = arc(max(v, -1)); Tb.append(np.interp(a, np.arctan2(P[:, 0], P[:, 1]), L / L[-1]))
    Tb = np.array(Tb); i = np.clip((z + 1) / .1, 0, 39.999); j = np.clip(th / math.pi * 180, 0, 179.999); p, q = i.astype(int), j.astype(int); x, y = i - p, j - q; f = (Tb[p, q] * (1 - x) + Tb[p + 1, q] * x) * (1 - y) + (Tb[p, q + 1] * (1 - x) + Tb[p + 1, q + 1] * x) * y
    return f * hd.HALF, V_of_z(z) + np.where(Q[:, 0] < 0, 4., 0.)
@njit(parallel=True, fastmath=True, cache=True)
def _samp2(T, x, y):
    n, m, k = T.shape; R = np.empty((len(x), k), np.float32)
    for i in prange(len(x)):
        a = min(max(x[i], 0.), m - 1.001); b = y[i] % n; p = int(a); q = int(b); a -= p; b -= q; q %= n; q1 = (q + 1) % n
        for c in range(k): R[i, c] = (T[q, p, c] * (1 - a) + T[q, p + 1, c] * a) * (1 - b) + (T[q1, p, c] * (1 - a) + T[q1, p + 1, c] * a) * b
    return R
def sample(T, u, v): n = T.shape[0]; return _samp2(T, u / hd.WU * n - .5, v / hd.WV * n - .5)


def paths(vol):
    """Lines drawn on the face: tear streaks, gashes, the lightning scar."""
    drop = lambda pts, s: vol.cling(spline(ry(pts, s), 60), 8); tears, gash, bolt = [], [], []
    for s in (1, -1):
        for pts, w in (([(1.72, .62, 4.58), (1.84, .22, 4.72), (1.76, -.12, 4.70), (1.66, -.44, 4.66)], .34), ([(1.90, .46, 4.18), (2.06, .05, 4.16), (1.98, -.28, 4.10), (1.86, -.52, 4.05)], .30), ([(1.98, .52, 3.70), (2.16, .10, 3.55), (2.14, -.24, 3.45), (2.0, -.56, 3.38)], .24), ([(1.60, .74, 4.84), (1.62, .30, 5.16), (1.56, .02, 5.32), (1.5, -.36, 5.38)], .20)): P = drop(pts, s); tears.append(np.column_stack([P, np.linspace(0, 1, len(P)) * 1.3, w * (1 - .45 * np.linspace(0, 1, len(P)))]))
    for pts in ([(-.55, 1.5, 6.3), (-1.2, 1.0, 6.0), (-1.62, .30, 5.6), (-1.7, -.2, 5.3)], [(-.30, 1.5, 5.8), (-1.1, 1.3, 5.45), (-1.66, .6, 5.1)], [(-.8, 1.2, 6.9), (-1.35, .6, 6.6), (-1.5, .0, 6.25), (-1.52, -.3, 6.05)]): P = drop(pts, 1); q = np.linspace(0, 1, len(P)); gash.append(np.column_stack([P, .085 * np.sin(math.pi * np.clip(q * .9 + .06, 0, 1)) ** .6]))
    g = np.random.default_rng(31); stack = [(np.array([1.95, 1.05, 2.75]), np.array([.1, -.62, -.12]), 2.7, .070)]
    while stack and len(bolt) < 40:
        p, d, L, r = stack.pop(); P = [p]; t = 0
        while t < L:
            st = .10; d = unit(d + g.normal(0, .42, 3)); q = vol.cling((P[-1] + d * st)[None], 4)[0]; P.append(q); t += st
            if g.random() < .16 and r > .018: stack.append((q, d + g.normal(0, .9, 3), (L - t) * .6, r * .62))
        P = np.array(P); q = np.linspace(0, len(P) - 1, (len(P) - 1) * 12 + 1); P = np.stack([np.interp(q, np.arange(len(P)), P[:, i]) for i in range(3)], 1); bolt.append(np.column_stack([P, r * np.linspace(1, .30, len(P))]))    # a point every 8 mm: the line is only 2 to 7 cm wide
    return np.array(tears), np.concatenate(gash), np.concatenate(bolt)


def nearest(P, fld, z, pth):
    tears, gash, bolt = pth; r = z['roots']; d, i = cKDTree(r[:, :3]).query(P, distance_upper_bound=.3, workers=3); root = np.where(np.isfinite(d), d / r[np.minimum(i, len(r) - 1), 3], 9).astype(F); rel = lambda L: (lambda d, i: np.where(np.isfinite(d), d / L[np.minimum(i, len(L) - 1), 3], 9).astype(F))(*cKDTree(L[:, :3]).query(P, distance_upper_bound=.3, workers=3)); T = tears.reshape(-1, 5); d, i = cKDTree(T[:, :3]).query(P, distance_upper_bound=.55, workers=3); ok = np.isfinite(d); i = np.minimum(i, len(T) - 1); j = np.minimum(i + 1, len(T) - 1); dr = T[j, :3] - T[i, :3]; side = np.cross(dr, P - T[i, :3]); side = np.sign(side[:, 0] + side[:, 1] + side[:, 2]) * d; tear = np.stack([np.where(ok, d / T[i, 4], 9), T[i, 3], np.where(ok, side, 0)], 1).astype(F)
    b = z['boulders']; d = np.full(len(P), 9., F)
    for c in b: d = np.minimum(d, np.sqrt(((P - c[:3]) ** 2).sum(1)) / c[3])
    return dict(boulder=ss(1.9, 1.5, d), root=root, tear=tear, gash=rel(gash), bolt=rel(bolt))


def main():
    z = np.load(f'{OUT}/form.npz'); V, Fa = mesh(z); rim = border(Fa); V[rim, 2] = 0; A = adj(Fa, len(V)); V = smooth(V, A, 4, rim); V, Fa = split(V, Fa); rim = border(Fa); V[rim, 2] = 0; V = smooth(V, adj(Fa, len(V)), 3, rim); N = normals(V, Fa); log('mesh', len(V), len(Fa))
    fld = {k: coarse(z, k) for k in ('skull', 'jaw', 'cav', 'bare', 'browed', 'horned', 'hooded')}; fld['jawshut'] = coarse(z, 'jawshut', z['jlo']); fld['horns'] = (z['horns'], None); w = ss(0, 1, .5 + (fld['skull'].at(V) - fld['jaw'].at(V)) / .9).astype(F); w *= ss(-.2, .6, V[:, 2])
    full = Vol.__new__(Vol); full.D = z['D']; full.lo = z['lo']; full.h = float(z['h']); full.n = full.D.shape
    Q = V + w[:, None] * (jaw_shut(V) - V); Nq = N + (w > .5)[:, None] * (N @ RJ - N); S = seeds(full, fld); S['tree'] = cKDTree(S['P'] + np.array([100., 0, 0]) * S['low'][:, None]); pth = paths(full); hide = dict(H=np.asarray(hd.load(keys=('H',))['H']))
    h, At = relief(V, N, Q, Nq, w, fld, S, nearest(V, fld, z, pth), hide); d = np.clip(h, -.2, .25); N2 = N; Vn = V + N2 * d[:, None]; Vn[rim, 2] = 0; Nn = normals(Vn, Fa); log('displaced', float(h.min()), float(h.max()))
    np.savez(f'{OUT}/high.npz', V=Vn.astype(F), N=Nn.astype(F), F=Fa.astype(np.int32), base=V.astype(F), w=w, h=h, rim=rim, **{'a_' + k: v for k, v in At.items()}, **{'s_' + k: v for k, v in S.items() if k != 'tree'}); log('saved')


if __name__ == '__main__': main()
