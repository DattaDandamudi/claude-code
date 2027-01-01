"""Ashram building blocks: bamboo, rope and lashings, thatch, hand-smoothed mud walls, weave."""
import numpy as np
from geo import *
import bl, sdf, openvdb

BAM, ROPE, WOOD, THATCH, MUD, CLAY, STONE, CLOTH = 'bamboo', 'rope', 'M_wood_old', 'M_thatch', 'M_plaster_lime', 'M_terracotta', 'M_sandstone_buff', 'M_cloth_cotton'


def wander(n, amp, corr, g):
    x = g.normal(size=n + 40); k = np.exp(-np.arange(20) / corr)
    return amp * np.convolve(x, k)[20:20 + n] / np.sqrt((k * k).sum())


def bamboo(a, b, r=0.035, l=0, seed=0, node=0.34, bend=0.012, taper=0.85, cap=True):
    """A culm with swollen node rings. The texture tile is one internode, so uv v counts nodes."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    g = rng(seed); L = np.linalg.norm(b - a); d = (b - a) / max(L, 1e-9)
    nn = max(1, int(round(L / node))); ph = g.uniform(0.2, 0.8)
    if l == 0:
        z, rr = [], []
        z += [0]; rr += [1]
        for i in range(nn + 1):
            c = (i + ph) / nn
            if 0.02 < c < 0.98:
                e = 0.013 / L
                z += [c - 2.2 * e, c - e, c, c + e, c + 2.2 * e]; rr += [1.0, 1.10, 1.0, 1.13, 1.0]
        z += [1]; rr += [1]
    else:
        z = np.linspace(0, 1, 3 if L > 1 and l == 1 else 2); rr = np.ones(len(z))
    z, rr = np.array(z), np.array(rr)
    side = norm(np.cross(d, [0.3, 1, 0.2])); up = np.cross(side, d)
    o = g.normal(0, bend * L, 2)
    P = a + d * (z * L)[:, None] + side * (o[0] * np.sin(np.pi * z))[:, None] + up * (o[1] * np.sin(np.pi * z * 1.0))[:, None]
    R = r * rr * (1 + (taper - 1) * z)
    s = [9, 6, 4][l] if r > 0.02 else [6, 4, 3][l]
    t = tube(P, R, s, BAM, cap=(cap, cap), unorm=True, uoff=g.uniform())
    t.U[:len(z) * (s + 1), 1] = np.repeat(z * nn - ph, s + 1)
    return t


def rope(P, r=0.012, l=0, seed=0, W=0.0, step=None, cap=True):
    P = np.asarray(P, float)
    if step or l:
        P = resample(P, step=(step or 0.1) * [1, 2, 4][l])
    s = [7 if r > 0.0075 else 5, 4, 3][l]
    t = tube(P, r, s, ROPE, cap=(cap and l == 0,) * 2, unorm=True, W=W if np.ndim(W) == 0 else np.interp(np.linspace(0, 1, len(P)), np.linspace(0, 1, len(W)), W))
    n = len(P) * (s + 1)
    t.U[:n, 1] = t.U[:n, 1] / (TAU * np.mean(r) * 1.35)
    return t


def lashing(c, axis, r, l=0, turns=5, rr=0.0065, seed=0, cross=None):
    """Cord wound round a joint: a tight helix, plus crossed turns if another pole is given."""
    if l == 2:
        return []
    g = rng(seed); c = np.asarray(c, float); B = basis(axis)
    m = [8, 5][l]
    if l == 1:
        return [tube(np.array([c - B[:, 2] * turns * rr, c + B[:, 2] * turns * rr]), r + rr, 7, ROPE, unorm=True, cap=(False, False))]
    th = np.linspace(0, TAU * turns, int(turns * m) + 1); z = np.linspace(-1, 1, len(th)) * turns * rr * 1.02
    R = (r + rr * 0.8) * (1 + 0.03 * wander(len(th), 1, 3, g))
    P = c + (B @ np.stack([np.cos(th) * R, np.sin(th) * R, z])).T
    P[-1] += B @ np.array([0.02, 0.03, 0.02]); P[0] += B @ np.array([-0.02, 0.02, -0.01])
    out = [rope(P, rr, 0)]
    if cross is not None:
        C = basis(cross); 
        for sg in (1, -1):
            ax = norm(B[:, 2] + sg * C[:, 2]); D = basis(ax); th = np.linspace(0, TAU * 2, 17)
            q = c + (D @ np.stack([np.cos(th) * r * 1.75, np.sin(th) * r * 1.75, np.linspace(-1, 1, 17) * rr * 2])).T
            out.append(rope(q, rr, 0))
    return out


def log(a, b, r, l=0, seed=0, mat=WOOD, knob=0.10, taper=0.85, bend=0.03, fork=0.0, sides=None):
    """A debarked trunk post, slightly crooked. fork: length of a Y crotch at b."""
    g = rng(seed); a, b = np.asarray(a, float), np.asarray(b, float); L = np.linalg.norm(b - a)
    n = [max(6, int(L / 0.16)), 5, 2][l]; u = np.linspace(0, 1, n); d = (b - a) / L; B = basis(d)
    o = np.stack([wander(n, bend * L * 0.4, 5, g), wander(n, bend * L * 0.4, 5, g), np.zeros(n)]) * np.sin(np.pi * u) if l < 2 else np.zeros((3, n))
    P = a + d * (u * L)[:, None] + (B @ o).T
    s = sides or [11, 7, 5][l]; th = np.linspace(0, TAU, s + 1)
    pf = 1 + knob * vnoise(np.stack([np.cos(th)[None] * 1.2 + seed + np.zeros((n, 1)), np.sin(th)[None] * 1.2 + np.zeros((n, 1)), (u * L * 1.6)[:, None] + np.zeros((1, s + 1))], -1)) if l < 2 else None
    R = r * (1 + (taper - 1) * u) * (1 + 0.12 * (1 - u) ** 4)
    out = [tube(P, R, s, mat, prof=pf, voff=g.uniform(0, 5))]
    if fork:
        for sg in (-1, 1):
            q = P[-1]; e = q + d * fork + B[:, 0] * sg * fork * 0.62
            m = q + d * fork * 0.42 + B[:, 0] * sg * fork * 0.42
            out.append(tube(resample([q - d * r, q + B[:, 0] * sg * r * 0.3, m, e], n=[7, 4, 3][l]), np.linspace(R[-1] * 0.86, R[-1] * 0.6, [7, 4, 3][l]), s, mat, voff=g.uniform(0, 5)))
    return out


# ------------------------------------------------------------------ mud: signed-distance walls
def sd_box(p, c, h, r=0.0):
    q = np.abs(p - np.asarray(c, float)) - np.asarray(h, float) + r
    return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - r


def smax(a, b, k):
    return -sdf.smin(-a, -b, k)


def mesh_fn(f, lo, hi, vox):
    """Dense evaluation of f(p) in slabs -> outward triangle mesh."""
    lo, hi = np.asarray(lo, float) - 3 * vox, np.asarray(hi, float) + 3 * vox
    n = np.ceil((hi - lo) / vox).astype(int) + 1
    ax = [lo[k] + np.arange(n[k]) * vox for k in range(3)]
    A = np.empty(n, np.float32)
    for i in range(0, n[0], 24):
        X = np.stack(np.meshgrid(ax[0][i:i + 24], ax[1], ax[2], indexing='ij'), -1)
        A[i:i + 24] = f(X.reshape(-1, 3)).reshape(X.shape[:3])
    b = 3 * vox
    g = openvdb.FloatGrid(b); g.gridClass = openvdb.GridClass.LEVEL_SET; g.copyFromArray(np.clip(A, -b, b))
    P, Q = g.convertToQuads(0.0)
    P = P.astype(float) * vox + lo
    T = np.concatenate([Q[:, [0, 1, 2]], Q[:, [0, 2, 3]]]).astype(np.int64)
    c = P[T[:, 0]]
    if ((c - c.mean(0)) * np.cross(P[T[:, 1]] - c, P[T[:, 2]] - c)).sum() < 0:
        T = T[:, ::-1]
    return P, T


_dense = {}


def solid(key, f, lo, hi, vox, tris_, mat, uv=None, detail=0.5):
    """SDF -> decimated Part with normals blended from the dense surface."""
    if key not in _dense:
        P, T = mesh_fn(f, lo, hi, vox); _dense[key] = (P, T, bl.vnormals(P, T))
    P, T, N = _dense[key]
    p, t = bl.decimate(P, T, min(tris_, len(T)))
    n = norm(bl.vnormals(p, t) * (1 - detail) + N[bl.nearest(P, p)] * detail) if tris_ > 1500 else bl.vnormals(p, t)
    q = Part(p, np.zeros((len(p), 2)), t, mat, N=n)
    q = boxuv(q)
    if uv is not None:
        q.U = uv(q)
    q.N = norm(q.N)
    return q


# ------------------------------------------------------------------ thatch
def thatch(surf, nu, l, seed=0, courses=6, closed=True, thick=0.075, eave=0.34, dens=1.0, vmax=1.0, under=True, over=0.0, ends=False, loose=1.0, eave_dens=1.0, sag_eave=0.25, v0=0.0):
    """Layered straw roof on surf(u,v)->(...,3); u in 0..1 round the eave, v 0 ridge .. 1 eave (strand direction).
    Each course is a shell whose ragged lower lip lifts off the one below; tapered straw clumps feather every lip, and the eave gets a deep fringe."""
    g = rng(seed); out = []
    U1 = np.linspace(0, 1, [nu, nu // 3, nu // 6][l] + 1)
    def P(u, v):
        return surf(np.asarray(u, float), np.asarray(v, float))
    e = 1e-3
    def fr(u, v):
        p = P(u, v); du = P(u + e, v) - P(u - e, v); dv = P(u, np.minimum(v + e, 1.2)) - P(u, v - e)
        dv = norm(dv); n = norm(np.cross(dv, du)) if closed else norm(np.cross(dv, du))
        return p, n, dv, norm(du)
    ue = P(U1, np.ones_like(U1)); per = arclen(ue)
    uc = per / 1.0
    Lv = arclen(P(np.full(24, 0.13), np.linspace(v0, 1, 24)))[-1]
    nc = courses if l == 0 else max(2, courses // 2) if l == 1 else 1
    fl = None
    for c in range(nc):
        a = v0 + (vmax - v0) * max(0, c / nc - 0.07); b = v0 + (vmax - v0) * (c + 1) / nc
        rows = [4, 3, 3][l]
        vv = np.linspace(a, b, rows)
        UU, VV = np.meshgrid(U1, vv)
        lip = (vnoise(np.stack([U1 * nu * 0.26 + c * 9.7, U1 * 0 + seed], -1)) * 0.4 + vnoise(np.stack([U1 * nu * 0.13 + c * 5.1, U1 * 0 + seed + 4], -1)) * 0.6) * 0.27 / nc
        if closed:
            lip[-1] = lip[0]
        VV = VV + lip[None] * np.linspace(0, 1, rows)[:, None] ** 2 * (0.4 if c == nc - 1 else 1)
        p, n, dv, du = fr(UU, VV)
        lift = thick * (0.15 + 0.85 * np.linspace(0, 1, rows) ** 1.3)[:, None] * (1 + 0.5 * vnoise(np.stack([UU * nu * 0.3 + 3.1 * c, VV * 3], -1))) + 0.02 * vnoise(p * 1.9 + seed)
        if closed:
            lift[:, -1] = lift[:, 0]
        Q = p + n * lift[..., None]
        # rolled lip down to the shell below
        Q = np.concatenate([Q, (Q[-1] - n[-1] * (lift[-1] * (0.55 if c < nc - 1 else 0.9))[:, None] - dv[-1] * 0.03)[None], (Q[-1] - n[-1] * (lift[-1] * (1.05 if c < nc - 1 else 2.1))[:, None] - dv[-1] * 0.10)[None]])
        V2 = np.concatenate([VV * Lv, VV[-1:] * Lv + 0.05, VV[-1:] * Lv + 0.12])
        uv = np.stack([np.repeat(uc[None], len(Q), 0) + c * 0.37, V2], -1)
        s = sheet(Q, uv, THATCH, crease=75)
        fn = np.cross(s.P[s.T[:, 1]] - s.P[s.T[:, 0]], s.P[s.T[:, 2]] - s.P[s.T[:, 0]]).sum(0)
        nn = n.reshape(-1, 3).sum(0)
        if fl is None:
            m = len(s.T) // 2; f1 = np.cross(s.P[s.T[:, 1]] - s.P[s.T[:, 0]], s.P[s.T[:, 2]] - s.P[s.T[:, 0]]); vi = s.T[:, 0] // len(U1); nl = n.reshape(-1, 3)[np.minimum(s.T[:, 0], n.shape[0] * n.shape[1] - 1)]
            fl = (f1 * nl).sum() < 0
        if fl:
            s.T = s.T[:, ::-1]
        out.append(s)
        # clumps along the lip
        if l < 2:
            last = c == nc - 1
            lu = per[-1] * (0.35 + 0.65 * (c + 1) / nc)
            for lay in ((0, 1) if last else (0,)):              # 0 outer straw, 1 the underside you see standing in the doorway
                k = int(lu * ((50 if last else 32) if lay == 0 else 26) * dens * (eave_dens if last else 1) * (1 if l == 0 else 0.30))
                cl = max(1, k // 7)
                cu = g.uniform(0, 1, cl); cdir = g.normal(0, 0.10, cl); clen = g.uniform(0.70, 1.25, cl)
                i = g.integers(0, cl, k); u = np.clip(cu[i] + g.normal(0, 0.10 / lu, k), 0, 1)
                lpu = np.interp(u, U1, lip * (0.4 if last else 1.0))
                back = g.uniform(0.08, 0.42 if not last else 0.34, k) / Lv
                p, n, dv, du = fr(u, b + lpu - back)
                lf = np.interp(u, U1, lift[-1])
                rise = np.interp(back * Lv, [0, 0.42], [1.0, 0.72])
                if lay == 0:
                    B = p + n * (lf * rise * g.uniform(0.98, 1.10, k) + g.uniform(0.002, 0.016, k))[:, None]
                else:
                    B = p + n * (lf * g.uniform(-1.3, 0.3, k))[:, None]
                D = norm(dv + du * (cdir[i] + g.normal(0, 0.075, k))[:, None] + n * g.normal(0.012, 0.028, k)[:, None])
                Ls = back * Lv + (eave if last else 0.15) * clen[i] * g.uniform(0.30, 1.1, k) * (1 if lay == 0 else 0.8)
                wd = g.uniform(0.009, 0.022, k) * (1 if l == 0 else 2.4)
                out.append(blades(B, D, Ls, wd, THATCH, curl=0.05, seg=2 if l == 0 else 1, wind=(0.0, 0.22 if last else 0.05), seed=seed + c * 13 + 5 + lay, side=du, gravity=sag_eave if last else 0.05, taper=0.25, face=n if lay == 0 else -n))
    if l == 0 and loose:
        k = int(per[-1] * Lv * 8 * loose)
        u, v = g.uniform(0, 1, k), g.uniform(v0 + 0.02, 0.97, k)
        p, n, dv, du = fr(u, v)
        D = norm(dv + du * g.normal(0, 0.30, k)[:, None] + n * g.uniform(0.0, 0.07, k)[:, None])
        out.append(blades(p + n * (thick * 0.95), D, g.uniform(0.2, 0.55, k), g.uniform(0.007, 0.015, k), THATCH, curl=0.10, seg=2, wind=(0, 0.05), seed=seed + 99, side=du, taper=0.3, face=n))
    if under:
        vv = np.linspace(max(v0, 0.03 if closed else 0.0), 0.985, [5, 4, 2][l]); UU, VV = np.meshgrid(U1, vv); p, n, dv, du = fr(UU, VV)
        s = sheet(p - n * 0.05, np.stack([np.repeat(uc[None], len(vv), 0), VV * Lv], -1), THATCH, crease=75)
        if not fl:
            s.T = s.T[:, ::-1]
        out.append(s)
    return out


def ridge_cap(line, l, seed=0, r=0.17, spread=0.42, dens=1.0):
    """Bundled straw saddle over the ridge, pinned with crossed sticks and two running poles."""
    g = rng(seed); line = resample(line, step=0.22); L = arclen(line)[-1]; out = []
    T, N, _ = frames(line); up = np.array([0, 1.0, 0]); S = norm(np.cross(T, up))
    a = np.linspace(-2.2, 2.2, [9, 6, 4][l])
    lump = 1 + 0.12 * vnoise(np.stack([arclen(line) * 2.1 + seed, arclen(line) * 0], -1))
    R = r * lump
    R = R * (0.55 + 0.45 * np.sqrt(np.clip(1 - (2 * np.linspace(0, 1, len(line)) - 1) ** 6, 0, 1)))
    ex = np.maximum(np.abs(a) - 1.2, 0)
    Q = line[:, None] + (S[:, None] * (np.sin(np.clip(a, -1.4, 1.4)) * 1.0 + np.sign(a) * ex * 0.9)[None, :, None] + up * (np.cos(np.clip(a, -1.4, 1.4)) - ex * 1.05)[None, :, None]) * R[:, None, None]
    s = sheet(Q, np.stack(np.broadcast_arrays(arclen(line)[:, None], (a * r)[None]), -1), THATCH, crease=80); f1 = np.cross(s.P[s.T[:, 1]] - s.P[s.T[:, 0]], s.P[s.T[:, 2]] - s.P[s.T[:, 0]])
    cc = (s.P[s.T[:, 0]] - line[np.clip(s.T[:, 0] // len(a), 0, len(line) - 1)])
    if (f1 * cc).sum() < 0:
        s.T = s.T[:, ::-1]
    out.append(s)
    if l < 2:
        k = int(L * 150 * dens * (1 if l == 0 else 0.2)); t = g.uniform(0, 1, k) * (len(line) - 1); i = t.astype(int).clip(0, len(line) - 2)
        sg = g.choice([-1, 1], k)[:, None]; p = line[i] + (line[i + 1] - line[i]) * (t - i)[:, None]; an = g.uniform(0.2, 1.2, k)[:, None]
        rr = R[i][:, None]
        B = p + (S[i] * sg * np.sin(an) + up * np.cos(an)) * rr * 1.03
        D = norm(S[i] * sg * np.cos(an) - up * np.sin(an) * 1.0 + T[i] * g.normal(0, 0.22, k)[:, None] - up * 0.25)
        out.append(blades(B, D, g.uniform(0.6, 1.2, k) * spread * (0.7 + 0.5 * an[:, 0]), g.uniform(0.010, 0.022, k) * (1 if l == 0 else 2.5), THATCH, curl=0.10, seg=2 if l == 0 else 1, seed=seed + 1, side=T[i], gravity=0.12, taper=0.3, wind=(0, 0.08), face=S[i] * sg * 0.6 + up))
        for sg in (-1, 1):
            q = line + (S * sg * 0.92 + up * 0.52) * (R * 1.12)[:, None]
            out.append(bamboo(q[0] - T[0] * 0.10, q[-1] + T[-1] * 0.1, 0.018, l, seed + 3 + sg, bend=0.004))
        m = max(2, int(L / 0.55))
        for j in range(m):
            t = (j + 0.5) / m * (len(line) - 1); i = int(t); c = line[i]; rj = R[i]
            for sg in (-1, 1):
                a0 = c + S[i] * sg * rj * 1.75 - up * rj * 0.62 + T[i] * g.normal(0, 0.03); b0 = c - S[i] * sg * rj * 0.55 + up * rj * 1.95 + T[i] * (0.03 * sg + g.normal(0, 0.03))
                out.append(tube(resample([a0, (a0 + b0) / 2 + S[i] * sg * rj * 0.16 + up * rj * 0.16, b0], n=[5, 3][l]), 0.0125, [6, 4][l], WOOD))
            if l == 0:
                out += lashing(c + up * rj * 1.25, T[i], 0.030, 0, 3, 0.006, seed + j)
    return out


def rafters(surf, us, l, r=0.03, v=(0.03, 0.97), off=0.10, seed=0, n=5):
    out = []
    if l == 2:
        return out
    for i, u in enumerate(us):
        vv = np.linspace(v[0], v[1], n if l == 0 else 3); p = surf(np.full(len(vv), u), vv)
        out.append(tube(p - np.array([0, off, 0]), np.linspace(r * 0.8, r, len(vv)), [7, 4][l], BAM, unorm=True, vscale=2.6, uoff=i * 0.3))
    return out


def withies(surf, vs, l, r=0.011, seed=0, off=0.065, n=60):
    """Battens running round under the thatch, across the rafters."""
    out = []
    if l:
        return out
    for i, v in enumerate(vs):
        u = np.linspace(0, 1, n); p = surf(u, np.full(n, v)); out.append(tube(p - np.array([0, off, 0]), r, 4, BAM, unorm=True, vscale=3, cap=(False, False)))
    return out


def cloth(P, l, thick=0.0, mat=CLOTH, W=0.0):
    s = sheet(P, mat=mat, double=True, W=W, crease=180)
    return s


def drape(c, w, d, n=18, m=12, seed=0, amp=0.02):
    return None


def wrap_cloth(c, axis, r, wdt, l=0, seed=0, tail=0.5, mat=CLOTH):
    """A strip knotted round a post with two hanging tails."""
    if l == 2:
        return []
    g = rng(seed); B = basis(axis); th = np.linspace(0, TAU, [17, 9][l]); z = np.linspace(-0.5, 0.5, [6, 3][l]) * wdt
    R = r + 0.008 + 0.010 * vnoise(np.stack([th[None] * 2 + seed + z[:, None] * 0, z[:, None] * 40 + th[None] * 0.8], -1))
    R[:, -1] = R[:, 0]
    P = np.asarray(c, float) + np.einsum('ij,hwj->hwi', B, np.stack([np.cos(th)[None] * R, np.sin(th)[None] * R, z[:, None] + 0.015 * np.sin(th * 2 + seed)[None]], -1))
    s = sheet(P, mat=mat, crease=180); f = np.cross(s.P[s.T[:, 1]] - s.P[s.T[:, 0]], s.P[s.T[:, 2]] - s.P[s.T[:, 0]])
    if (f * (s.P[s.T[:, 0]] - np.asarray(c))).sum() < 0:
        s.T = s.T[:, ::-1]
    out = [s]
    k = np.asarray(c, float) + B[:, 0] * (r + 0.015)
    out.append(blob(k, 0.032, mat, sub=[2, 1][l], amp=0.35, freq=2.4, seed=seed))
    for t in range(2):
        h = [9, 5][l]; w = [5, 3][l]; v = np.linspace(0, 1, h)[:, None]; u = np.linspace(-0.5, 0.5, w)[None]
        L = tail * g.uniform(0.7, 1.1); sd = (t - 0.5) * 0.12
        fold = 0.022 * np.sin(u * 7 + t * 2 + v * 2.5) * (0.3 + v)
        X = B[:, 1][None, None] * (u * wdt * (0.45 + 0.5 * v) + sd * v)[..., None] + np.array([0, -1, 0])[None, None] * (v * L)[..., None] + B[:, 0][None, None] * (0.03 + fold + 0.05 * v ** 2)[..., None]
        out += sheet(k + X, mat=mat, W=np.repeat(v ** 1.5, w, 1) * 0.8, double=True, crease=180)
    return out


def weave_basket(prof, l, seed=0, stakes=22, strip=0.026, mat='cane', rim=True, sx=1.0):
    """Real over-under weave on a surface of revolution. prof(h 0..1) -> (radius, height)."""
    g = rng(seed); out = []
    h = np.linspace(0, 1, 40); pr = np.array([prof(x) for x in h]); s = arclen(np.c_[pr, np.zeros(40)]); L = s[-1]
    if l == 2 or l == 1:
        n = [0, 9, 5][l]; hh = np.linspace(0, 1, n); q = np.array([prof(x) for x in hh]); a = lathe(q, [0, 18, 9][l], mat); b = a.copy(); b.T = b.T[:, ::-1]; b.P = b.P * [0.965, 1, 0.965]
        o = [a, b]
        if rim:
            th = np.linspace(0, TAU, [0, 19, 10][l]); R, y = prof(1); o.append(tube(np.stack([np.cos(th) * R, th * 0 + y, np.sin(th) * R], 1), 0.014, 4, mat, cap=(False, False)))
        c = fan(np.stack([np.cos(np.linspace(0, TAU, 13)[:-1]) * prof(0)[0], np.full(12, prof(0)[1] + 0.012), -np.sin(np.linspace(0, TAU, 13)[:-1]) * prof(0)[0]], 1), mat); return [xf(p, s=(1, 1, sx)) for p in o + [c]]
    ns = stakes * 2 + 1 if stakes % 2 == 0 else stakes * 2
    ns = stakes | 1
    nr = int(L / (strip * 1.02))
    amp = strip * 0.17
    for i in range(nr):
        hh = np.interp((i + 0.5) / nr * L, s, h); R, y = prof(hh); R2, y2 = prof(min(1, hh + 0.02)); t = norm(np.array([R2 - R, y2 - y, 0]))
        m = ns * 4 + 1; th = np.linspace(0, TAU, m); w = np.cos(th * ns / 1.0 * 0.5 * 1.0 + np.pi * i) if False else np.sin(th * ns * 0.5 + np.pi * i * 1.0 + np.pi * 0.5 * 0)
        w = np.cos(ns * th / 2 + np.pi * i + (0 if i % 2 == 0 else 0))
        RR = R + amp * w * 1.2
        c = np.stack([np.cos(th) * RR, np.full(m, y), np.sin(th) * RR], -1)
        out_ = np.stack([np.cos(th), th * 0, np.sin(th)], -1); tn = np.stack([np.cos(th) * t[0], th * 0 + t[1], np.sin(th) * t[0]], -1); nn = np.stack([np.cos(th) * t[1], th * 0 - t[0], np.sin(th) * t[1]], -1)
        hw = strip * 0.5 * g.uniform(0.86, 0.98)
        v = arclen(c); uo = g.uniform(0, 3)
        P = np.stack([c - tn * hw + nn * 0.0005, c + nn * 0.0022, c + tn * hw + nn * 0.0005], 0)
        uv = np.stack([np.repeat(np.array([0, 0.5, 1.0])[:, None], m, 1), np.repeat((v * 4 + uo)[None], 3, 0)], -1)
        a = sheet(P, uv, mat, crease=80); b = sheet(P - nn[None] * 0.004, uv, mat, flip=True, crease=80); 
        f = np.cross(a.P[a.T[:, 1]] - a.P[a.T[:, 0]], a.P[a.T[:, 2]] - a.P[a.T[:, 0]]); 
        if (f * (a.P[a.T[:, 0]] - [0, y, 0])).sum() < 0:
            a.T, b.T = a.T[:, ::-1], b.T[:, ::-1]
        out += [a, b]
    for k in range(ns):
        th = TAU * k / ns * 1.0; hh = np.linspace(0, 1, nr + 1); q = np.array([prof(x) for x in hh])
        sgn = np.array([1 if (i + k) % 2 else -1 for i in range(nr + 1)]) * 0.5
        w = -np.cos(ns * th / 2 + np.pi * (np.arange(nr + 1)))
        R = q[:, 0] + amp * w * 0.9; c = np.stack([np.cos(th) * R, q[:, 1], np.sin(th) * R], 1); tn = np.array([-np.sin(th), 0, np.cos(th)])
        P = np.stack([c - tn * strip * 0.33, c + tn * strip * 0.33], 1); uv = np.stack([np.repeat(np.array([[0, 1.0]]), nr + 1, 0), np.repeat((arclen(c) * 4)[:, None], 2, 1)], -1)
        out += sheet(P, uv, mat, double=True, crease=80)
    if rim:
        R, y = prof(1); 
        for dy, rr in ((0, 0.013), (0.0, 0.0)):
            if rr:
                m = 48; th = np.linspace(0, TAU, m + 1); out.append(tube(np.stack([np.cos(th) * R, th * 0 + y + dy, np.sin(th) * R], 1), rr, 6, mat, cap=(False, False), unorm=True, vscale=4))
        th = np.linspace(0, TAU * 34, 34 * 5 + 1); q = np.stack([np.cos(th / 34) * (R + np.cos(th) * 0.0165), y + np.sin(th) * 0.0165, np.sin(th / 34) * (R + np.cos(th) * 0.0165)], 1); out.append(tube(q, 0.0035, 3, mat, cap=(False, False), unorm=True, vscale=4))
    r0, y0 = prof(0); out.append(fan(np.stack([np.cos(np.linspace(0, TAU, 25)[:-1]) * r0, np.full(24, y0 + 0.006), -np.sin(np.linspace(0, TAU, 25)[:-1]) * r0], 1), mat, U=np.zeros((25, 2)) + rng(1).uniform(0, 1, (25, 2)) * 0.8))
    return [xf(p, s=(1, 1, sx)) for p in out]


def pot(prof, l, seed=0, mat=CLAY, segs=None, tk=0.012, wob=0.02, inner=0.45):
    """Wheel-thrown vessel with wall thickness, turned back inside the mouth."""
    prof = np.asarray(prof, float); segs = segs or [30, 16, 9][l]
    q = resample(np.c_[prof, np.zeros(len(prof))], n=[26, 12, 7][l])[:, :2]
    k = max(2, int(len(q) * inner)); ins = q[-k:][::-1].copy(); ins[:, 0] = np.maximum(ins[:, 0] - tk, 0.004); ins[0] = q[-1] + [-tk * 0.5, tk * 0.4]
    if l == 0:          # throwing rings
        q[:, 0] *= 1 + 0.006 * np.sin(np.arange(len(q)) * 1.9 + seed)
    p = lathe(np.vstack([[0.001, q[0, 1]], q, ins]), segs, mat, wob=wob, seed=seed, crease=60)
    return p


def stones(cent, sizes, mat, l, seed=0, amp=0.16, flat=0.3):
    return [blob(c, s, mat, sub=[3, 2, 1][l] if s > 0.12 else [2, 1, 0][l], amp=amp, seed=seed + i, squash=rng(seed + i).uniform(0.75, 1.2, 3) * [1, 0.7, 1], flat=flat) for i, (c, s) in enumerate(zip(cent, sizes))]
