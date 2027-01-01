"""Pieces -> COLOR_0 (r AO, g convex wear, b cavity, a wind), node tree, GLB."""
import numpy as np
from geo import *
import bl
from glb import GLB


class Piece:
    def __init__(s, name):
        s.name = name
        s.lod = {}
        s.col = []
        s.empties = []
        s.kids = []            # swinging or loose sub-nodes: (Piece-like, pos)
        s.ao = dict(dist=1.0, samples=64)
        s.extras = {}

    def empty(s, suffix, pos, q=None):
        s.empties.append((suffix, np.asarray(pos, float), q))

    def kid(s, sub, pos):
        s.kids.append((sub, np.asarray(pos, float)))


def color(fin, ao_opt, offset=(0, 0, 0), log=print, occl=()):
    """fin: list of finished prims. Adds C uint8 rgba."""
    solid = [f for f in fin if f.get('ao') is None]
    if solid:
        o, P, T = 0, [], []
        for f in solid:
            P.append(f['P'] + np.asarray(offset)); T.append(f['T'] + o); o += len(f['P'])
        P, T = np.vstack(P), np.vstack(T)
        ao = bl.bake_ao(P, T, dist=ao_opt.get('dist', 1.0), samples=ao_opt.get('samples', 64), ground=ao_opt.get('ground', True), occluders=occl)
        raw, o = ao, 0
        w = weld(P); n = w.max() + 1
        am = np.bincount(w, ao, n) / np.maximum(np.bincount(w, minlength=n), 1)
        ao = 0.65 * am[w] + 0.35 * ao
        ao = bl.smooth_scalar(ao, T, 1)
        o = 0
        for f in solid:
            k = len(f['P']); f['ao'] = ao[o:o + k]; r = raw[o:o + k]; o += k
            # faces no ray ever leaves (between bricks, inside log stacks and weaves): small, above the ground, black at all three corners
            t = f['T']; q = f['P'][t]; size = np.linalg.norm(q - q[:, [1, 2, 0]], axis=2).max(1)
            dead = (r[t].max(1) < 0.004) & (size < 0.22) & (q[:, :, 1].min(1) + offset[1] > 0.03)
            if dead.any():
                f['T'] = t = t[~dead]; u, inv = np.unique(t, return_inverse=True); f['T'] = inv.reshape(-1, 3)
                for a in ('P', 'N', 'U', 'W', 'ao'):
                    f[a] = f[a][u]
    for f in fin:
        n = len(f['P'])
        if f['mat'].startswith('leaf') or f.get('flat'):
            e = np.zeros(n); c = np.zeros(n)
        elif f['mat'] == 'M_thatch':                 # straw by straw: some bleached (g), some grey with dust (b); thin blades have no meaningful curvature
            r, big = strands(f['T'], n); nz = vnoise(f['P'] * 1.7)
            s1 = np.where(big, 0.25 + 0.25 * nz, r); s2 = np.where(big, 0.25 - 0.2 * nz, (r * 7.13) % 1)
            f['ao'] = 0.22 + 0.78 * np.clip(f['ao'], 0, 1) ** 0.8
            e = np.clip(0.75 * s1 ** 2.2, 0, 1); c = np.clip(0.30 * s2 ** 2 + 0.30 * (1 - f['ao']), 0, 1)
        else:
            k = curvature(f['P'], f['N'], f['T'])
            nz = 0.75 + 0.5 * vnoise(f['P'] * 3.1)
            e = np.clip(smoothstep(0.10, 0.42, k) * nz, 0, 1)
            c = np.clip(np.maximum(smoothstep(0.05, 0.35, -k), 0.75 * (1 - np.clip(f['ao'], 0, 1)) ** 1.2) * (0.8 + 0.4 * nz), 0, 1)
        f['C'] = np.stack([np.clip(f['ao'], 0, 1), e, c, np.clip(f['W'], 0, 1)], 1)
        f['C'] = np.round(f['C'] * 255).astype(np.uint8)
    return fin


def strands(T, n, it=10):
    """A random number per loose piece of straw, and which vertices belong to large shells instead."""
    L = np.arange(n)
    for _ in range(it):
        m = L[T].min(1)
        for a in range(3):
            np.minimum.at(L, T[:, a], m)
    cnt = np.bincount(L, minlength=n)[L]
    return (np.sin(L * 12.9898) * 43758.5453) % 1.0, cnt > 24


class Kit:
    def __init__(s, work):
        s.pieces, s.imgs, s.defs = [], {}, {}

    def add(s, p):
        s.pieces.append(p)

    def image(s, k, path, mime):
        s.imgs[k] = (path, mime)

    def matdef(s, name, d):
        s.defs[name] = d

    def write(s, out, log=print):
        g = GLB()
        tex = {}
        for k, (p, m) in s.imgs.items():
            tex[k] = g.image(open(p, 'rb').read(), m, k)
        def res(d):
            d = dict(d)
            for k, v in list(d.items()):
                if isinstance(v, dict):
                    d[k] = res(v)
                elif k.endswith('Texture') and isinstance(v, str):
                    d[k] = dict(index=tex[v])
            return d
        g.matdefs = {k: res(v) for k, v in s.defs.items()}
        stats = {}
        for p in s.pieces:
            root = g.node(p.name, extras=p.extras or None)
            stats[p.name] = s._piece(g, p, root, p.name, log)
        g.write(out)
        return stats

    def _piece(s, g, p, root, nm, log, offset=(0, 0, 0)):
        cnt = []
        for l in sorted(p.lod):
            by = {}
            for q in p.lod[l]:
                by.setdefault((q.mat, q.ao is not None), []).append(finish(q))
            fin = []
            for (m, _), fs in by.items():
                o, A = 0, {k: [] for k in ('P', 'N', 'U', 'W', 'T', 'ao')}
                for f in fs:
                    for k in ('P', 'N', 'U', 'W'):
                        A[k].append(f[k])
                    A['T'].append(f['T'] + o); o += len(f['P'])
                    if f['ao'] is not None:
                        A['ao'].append(f['ao'])
                fin.append(dict(P=np.vstack(A['P']), N=np.vstack(A['N']), U=np.vstack(A['U']), W=np.concatenate(A['W']), T=np.vstack(A['T']), ao=np.concatenate(A['ao']) if A['ao'] else None, mat=m))
            color(fin, p.ao, offset)
            g.node(f'{nm}_LOD{l}', root, g.mesh(f'{nm}_LOD{l}', fin))
            cnt.append((sum(len(f['T']) for f in fin), sum(len(f['P']) for f in fin)))
        if p.col:
            o, P, T = 0, [], []
            for q in p.col:
                P.append(q.P); T.append(q.T + o); o += len(q.P)
            P, T = np.vstack(P), np.vstack(T)
            w = weld(P, 1e-3); uq, first = np.unique(w, return_index=True)
            T = w[T]; T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])]
            g.node(f'{nm}_COL', root, g.mesh(f'{nm}_COL', [dict(P=P[first], T=T)]))
            cnt.append(('col', len(T)))
        for suf, pos, q in p.empties:
            g.node(f'{nm}.{suf}', root, t=pos, q=q)
        for sub, pos in p.kids:
            r = g.node(f'{nm}.{sub.name}', root, t=pos, extras=sub.extras or None)
            cnt.append((sub.name, s._piece(g, sub, r, f'{nm}.{sub.name}', log, offset=pos)))
        log(nm, cnt)
        return cnt
