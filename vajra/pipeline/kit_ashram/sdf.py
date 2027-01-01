"""Sparse signed-distance modelling of fused round-ish forms (trunks, roots, bones): capsule chains smooth-unioned on a sparse voxel grid
and extracted with OpenVDB. Runs inside Blender's python. Also gives every surface point a (chain, arc length, angle) for bark uv."""
import numpy as np
import openvdb
from geo import norm, frames, arclen, vnoise, Part

TAU = np.pi * 2


class Chain:
    """Capsule chain. flute: ridge amplitude as a fraction of radius. fin: height of a curtain hanging below the axis (buttress)."""

    def __init__(s, path, r, k=0.12, flute=0.0, nf=6, seed=0, fin=None, group=0, fine=0.0):
        s.p = np.asarray(path, float)
        n = len(s.p)
        s.r = np.broadcast_to(np.asarray(r, float), (n,)).astype(float)
        s.k, s.flute, s.nf, s.group, s.fine = k, flute, nf, group, fine
        s.fin = None if fin is None else np.asarray(fin, float)
        s.s = arclen(s.p)
        s.T, s.N, s.B = frames(s.p)
        s.ph = np.random.default_rng(seed).uniform(0, TAU, 8)
        s.seed = seed
        s.a, s.b = s.p[:-1], s.p[1:]
        circ = TAU * np.average(s.r)
        n = max(1, round(circ))
        s.nu = n if circ < 2.6 else max(2, 2 * round(circ / 2))
        s.vs = min(1.6, s.nu / circ)

    def field(s, X, sel=None):
        """X (m,3) -> distance, arclength, angle. sel: segment indices to consider."""
        idx = np.arange(len(s.a)) if sel is None else sel
        a, b = s.a[idx], s.b[idx]
        ra, rb = s.r[:-1][idx], s.r[1:][idx]
        d = b - a
        pa = X[:, None, :] - a[None]
        if s.fin is None:
            dd = (d * d).sum(1)
            t = np.clip(np.einsum('msk,sk->ms', pa, d) / dd, 0, 1)
            q = pa - t[..., None] * d
            D = np.sqrt((q * q).sum(-1)) - (ra + (rb - ra) * t)
        else:
            dh = d.copy(); dh[:, 1] = 0
            dd = np.maximum((dh * dh).sum(1), 1e-9)
            t = np.clip(np.einsum('msk,sk->ms', pa, dh) / dd, 0, 1)
            q = pa - t[..., None] * d
            h = s.fin[:-1][idx] + (s.fin[1:] - s.fin[:-1])[idx] * t
            y = q[..., 1]
            y2 = np.where(y > 0, y, np.minimum(0, y + h))
            low = np.clip(-y / np.maximum(h, 1e-3), 0, 1)       # the curtain widens a little toward the ground
            D = np.sqrt(q[..., 0] ** 2 + q[..., 2] ** 2 + y2 ** 2) - (ra + (rb - ra) * t) * (1 + 0.35 * low * (h > 0.05))
        j = np.argmin(D, 1)
        m = np.arange(len(X))
        D, t, q = D[m, j], t[m, j], q[m, j]
        i = idx[j]
        al = s.s[i] + (s.s[i + 1] - s.s[i]) * t
        nn = s.N[i] + (s.N[i + 1] - s.N[i]) * t[:, None]
        bb = s.B[i] + (s.B[i + 1] - s.B[i]) * t[:, None]
        th = np.arctan2((q * bb).sum(1), (q * nn).sum(1))
        if s.flute:
            r = s.r[i] + (s.r[i + 1] - s.r[i]) * t
            w = al * 0.9 + s.seed * 7.7
            wob = 0.9 * np.sin(al * 0.7 + s.ph[0]) + 0.5 * np.sin(al * 1.9 + s.ph[1])
            f = (0.55 * np.abs(np.sin(0.5 * s.nf * th + wob + s.ph[2])) + 0.3 * np.abs(np.sin(0.5 * (s.nf * 2 - 1) * th - 1.7 * wob + s.ph[3])) - 0.5
                 + 0.55 * vnoise(np.stack([np.cos(th) * 1.4 + w, np.sin(th) * 1.4 + s.ph[4], al * 0.8 / max(0.35, np.mean(s.r) * 2)], -1)))
            D = D - s.flute * r * f
            if s.fine:                # cords and fissures running with the grain
                k = np.maximum(4, np.round(TAU * np.mean(s.r) / 0.17)); q = k * th + 1.6 * np.sin(al * 1.3 + s.ph[5]) + 2.2 * vnoise(np.stack([np.cos(th) * 2.2 + s.ph[6], np.sin(th) * 2.2, al * 0.9], -1))
                g = 1 - np.abs(np.sin(q * 0.5)); m = 0.55 + 0.6 * vnoise(np.stack([np.cos(th) * 1.7 + s.ph[7], np.sin(th) * 1.7 + 5, al * 0.55], -1))
                D = D + s.fine * np.minimum(1, r / 0.35) * (g ** 3 * 1.5 - 0.35) * m
        return D, al, th


def smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * 0.25


class Field:
    def __init__(s, chains, extra=None, carve=None):
        s.ch = chains
        s.extra, s.carve = extra, carve
        s.A = np.concatenate([c.a for c in chains]); s.Bb = np.concatenate([c.b for c in chains])
        s.R = np.concatenate([np.maximum(c.r[:-1], c.r[1:]) for c in chains])
        s.F = np.concatenate([np.zeros(len(c.a)) if c.fin is None else np.maximum(c.fin[:-1], c.fin[1:]) for c in chains])
        s.ci = np.concatenate([np.full(len(c.a), i) for i, c in enumerate(chains)])
        s.si = np.concatenate([np.arange(len(c.a)) for c in chains])

    def near(s, c, reach):
        """Segments whose surface may lie within reach of point c."""
        lo = np.minimum(s.A, s.Bb); hi = np.maximum(s.A, s.Bb)
        lo = lo.copy(); lo[:, 1] -= s.F
        q = np.maximum(np.maximum(lo - c, c - hi), 0)
        return np.flatnonzero(np.sqrt((q * q).sum(1)) - s.R * 1.35 < reach)

    def eval(s, X, sel):
        d = np.full(len(X), 1e3)
        ci = s.ci[sel]
        for c in np.unique(ci):
            ch = s.ch[c]
            dc, _, _ = ch.field(X, s.si[sel[ci == c]])
            d = smin(d, dc, ch.k)
        if s.extra is not None:
            d = s.extra(X, d)
        return d

    def mesh(s, vox, band=3, verbose=True):
        BS = 24
        size = BS * vox
        lo, hi = [], []
        P = np.concatenate([s.A, s.Bb]); R = np.concatenate([s.R, s.R]); F = np.concatenate([s.F, s.F])
        bl = set()
        for a, b, r, f in zip(s.A, s.Bb, s.R, s.F):
            m0 = np.minimum(a, b) - r * 1.35 - 0.15; m1 = np.maximum(a, b) + r * 1.35 + 0.15
            m0[1] -= f
            i0, i1 = np.floor(m0 / size).astype(int), np.floor(m1 / size).astype(int)
            for i in range(i0[0], i1[0] + 1):
                for j in range(i0[1], i1[1] + 1):
                    for k in range(i0[2], i1[2] + 1):
                        bl.add((i, j, k))
        bg = band * vox
        g = openvdb.FloatGrid(bg)
        g.gridClass = openvdb.GridClass.LEVEL_SET
        ax = np.arange(BS) * vox
        L = np.stack(np.meshgrid(ax, ax, ax, indexing='ij'), -1).reshape(-1, 3)
        hd = size * 0.5 * 3 ** 0.5
        n = 0
        ax4 = np.linspace(0, size, 5)
        C = np.stack(np.meshgrid(ax4, ax4, ax4, indexing='ij'), -1).reshape(-1, 3)
        for b in bl:
            o = np.array(b) * size
            sel = s.near(o + size / 2, hd + bg + 0.12)
            if not len(sel):
                continue
            dc = s.eval(o + C, sel)
            if np.abs(dc).min() > size / 4 * 0.9 + bg * 0.5 + 0.03:
                continue
            d = s.eval(o + L, sel)
            d = np.clip(d, -bg, bg).astype(np.float32).reshape(BS, BS, BS)
            g.copyFromArray(d, ijk=tuple(int(v) * BS for v in b), tolerance=0.0)
            n += 1
        g.prune()
        g.signedFloodFill()
        pts, quads = g.convertToQuads(0.0)
        P = pts.astype(float) * vox
        T = np.concatenate([quads[:, [0, 1, 2]], quads[:, [0, 2, 3]]]).astype(np.int64)
        # orient outwards (VDB quads wind the other way round)
        c = P[T[:, 0]]
        fn = np.cross(P[T[:, 1]] - c, P[T[:, 2]] - c)
        vol = (c * fn).sum()
        if vol < 0:
            T = T[:, ::-1]
        if verbose:
            print(f'  sdf: {len(bl)} blocks, {n} written, {len(P)} verts {len(T)} tris')
        return P, T

    def params(s, X):
        """Nearest chain for each point (hard min)."""
        size = 1.2
        key = np.floor(X / size).astype(int)
        uq, inv = np.unique(key, axis=0, return_inverse=True)
        inv = inv.reshape(-1)
        best = np.full(len(X), 1e9); bc = np.zeros(len(X), int)
        order = np.argsort(inv, kind='stable')
        sp = np.split(order, np.cumsum(np.bincount(inv))[:-1])
        for u, idx in zip(uq, sp):
            sel = s.near((u + 0.5) * size, size * 0.87 + 0.25)
            if not len(sel):
                sel = s.near((u + 0.5) * size, 3.0)
            ci = s.ci[sel]
            for c in np.unique(ci):
                d, _, _ = s.ch[c].field(X[idx], s.si[sel[ci == c]])
                b = d < best[idx]
                best[idx[b]] = d[b]; bc[idx[b]] = c
        return bc

    def uv(s, P, T, mat, W=None):
        """Bark uv: one chart per chain, u wraps a whole number of metres round the girth. Returns a Part with split vertices."""
        cen = P[T].mean(1)
        bc = s.params(P)
        fc = bc[T]
        f = np.where(fc[:, 1] == fc[:, 2], fc[:, 1], fc[:, 0])
        # majority smoothing across edges keeps chart borders in the creases
        cp = P[T].reshape(-1, 3)
        U = np.zeros((len(T) * 3, 2)); AL = np.zeros(len(T) * 3)
        fr = np.repeat(f, 3)
        for c in np.unique(f):
            ch = s.ch[c]
            i = np.flatnonzero(fr == c)
            for j in range(0, len(i), 20000):
                q = i[j:j + 20000]
                _, al, th = ch.field(cp[q])
                U[q, 0] = th / TAU
                AL[q] = al
            U[i, 1] = AL[i] * ch.vs + ch.ph[5]
        th = U[:, 0].reshape(-1, 3)
        th = th - np.round(th - th[:, :1])
        U[:, 0] = (th * np.array([s.ch[c].nu for c in f])[:, None]).reshape(-1)
        key = np.concatenate([T.reshape(-1)[:, None], fr[:, None], np.round(U * 512).astype(np.int64)], 1)
        _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        vi = T.reshape(-1)[first]
        p = Part(P[vi], U[first], inv.reshape(-1, 3), mat, 0 if W is None else W[vi], crease=80)
        return p, vi
