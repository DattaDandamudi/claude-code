"""High head + parts -> game mesh with one atlas, weights and morphs.    python low.py [skin_tris]      reads high.npz, writes low.npz"""
import os, sys, math, time, numpy as np
from scipy.spatial import cKDTree
from clay import ss, unit, rot
import parts as pt, form as fm
from skin import adj, smooth, normals, border, coarse
from form import EYE, HINGE, ry
OUT = fm.OUT; T0 = time.time()
BONES = ['root', 'head', 'jaw', 'hood_l', 'hood_r', 'lid_l', 'lid_r', 'fang_l', 'fang_r', 'tongue_01', 'tongue_02', 'tongue_03', 'tongue_04']
def log(*a): print(f'{time.time() - T0:6.1f}', *a, flush=True)


def main(nt=100000):
    import xatlas; from mo import simplify
    z = np.load(f'{OUT}/high.npz'); V = z['V'].astype(float); F = z['F'].astype(np.int64); rim = z['rim']; A = adj(F, len(V)); Vs = smooth(V, A, 5, rim); log('smoothed')
    v = Vs; f, = simplify(Vs, F, [f'{nt}:.02:p']); u, inv = np.unique(f, return_inverse=True); v = v[u]; f = inv.reshape(-1, 3); r = border(f); log('low', len(v), len(f), 'rim', len(r), 'rim z', v[r, 2].min(), v[r, 2].max()); v[r, 2] = 0
    t = cKDTree(V); _, i = t.query(v, workers=3); jaw = z['w'][i]; ins = z['a_inside'][i]; hood = z['a_hood'][i]; base = z['base'][i]
    groups = [dict(name='skin', V=v, F=f, kind=0, st=np.zeros((len(v), 2)), jaw=jaw, ins=ins)]
    for p in pt.parts(): groups.append(p)
    # one list of pieces for the atlas: the face gets most of the sheet, the gullet least
    c = v[f].mean(1); I = ins[f].mean(1); reg = np.where(I > .5, 0, np.where((c[:, 2] > 2.6) & (c[:, 1] > -2.2), 2, 1)); As = adj(f, len(v)); flat = v.copy()
    for _ in range(14): flat = flat + .6 * (As @ flat - flat)
    P = []; at = xatlas.Atlas()
    for k, d in ((0, .55), (1, .95), (2, 1.30)): P.append(dict(g=0, tri=f[reg == k], d=d, flat=flat))
    n = len(P)
    for gi, g in enumerate(groups[1:], 1): P.append(dict(g=gi, tri=g['F'], d={1: 1.9, 2: 1.0, 3: .8, 4: .8}[g['kind']], flat=g['V']))
    for p in P: u, inv = np.unique(p['tri'], return_inverse=True); p['u'] = u; p['f'] = inv.reshape(-1, 3).astype(np.uint32); at.add_mesh((p['flat'][u] * p['d']).astype(np.float32), p['f'])
    co = xatlas.ChartOptions(); co.max_cost = 6.; co.normal_deviation_weight = 1.2; co.roundness_weight = .05; co.straightness_weight = 3.; co.normal_seam_weight = 1.; co.max_iterations = 2; po = xatlas.PackOptions(); po.resolution = 4096; po.padding = 5; po.bilinear = True; po.bruteForce = False; po.rotate_charts = True; log('atlas ...'); at.generate(co, po); log('atlas', at.width, at.height, 'charts', at.chart_count, 'fill', [round(at.get_utilization(i), 3) for i in range(at.atlas_count)])
    Vo, No, Uo, Fo, Wo, K, St, Gr = [], [], [], [], [], [], [], []; off = 0
    for mi, p in enumerate(P):
        vm, fi, uv = at[mi]; g = groups[p['g']]; ids = p['u'][vm]; X = g['V'][ids]; N = g.setdefault('N', normals(np.asarray(g['V'], float), np.asarray(g['F'], np.int64)))
        if g['kind'] in (2, 3, 4) and 'seamfix' not in g: g['seamfix'] = 1; tt = cKDTree(g['V']); q = tt.query_pairs(1e-5, output_type='ndarray'); M = N.copy(); [np.add.at(M, q[:, a], N[q[:, 1 - a]]) for a in (0, 1)]; g['N'] = N = M / np.maximum(1e-9, np.linalg.norm(M, axis=1, keepdims=True))
        W = np.zeros((len(ids), len(BONES)))
        if g['kind'] == 0:
            j = g['jaw'][ids]; b = base[ids]; hd = np.clip(hood[ids], 0, 1) * ss(1.55, 2.3, np.abs(b[:, 0])); W[:, 2] = j
            for s, nm in ((1, 'hood_l'), (-1, 'hood_r')): W[:, BONES.index(nm)] = hd * (b[:, 0] * s > 0) * (1 - j)
            W[:, 1] = 1 - W.sum(1)
        else:
            for nm, w in g['W'].items(): W[:, BONES.index(nm)] = np.broadcast_to(w, (len(g['V']),))[ids]
        Vo.append(X); No.append(N[ids]); Uo.append(uv); Fo.append(fi.astype(np.int64) + off); Wo.append(W); K.append(np.full(len(ids), g['kind'])); St.append(g['st'][ids]); Gr.append(np.full(len(ids), p['g'])); off += len(ids)
    V, N, U, F, W, K, St, Gr = [np.concatenate(a) for a in (Vo, No, Uo, Fo, Wo, K, St, Gr)]; uvs = (U * (at.width, at.height)); S = max(at.width, at.height); U = uvs / S if U.max() <= 1.0001 else U / S
    # morphs, in the sculpted pose
    lids = pt.lids(); dl = np.zeros_like(V)
    for gi, g in enumerate(groups):
        if g['kind'] == 1: L = lids[0 if g['name'] == 'lid_l' else 1]; m = Gr == gi; dl[m] = pt.lid_turn(V[m], L, pt.LID['shut'] - pt.LID['margin'] + pt.LID['heavy']) - V[m]
    sk = (K == 0) | (K == 4); ax = np.abs(V[:, 0]); up = ss(.1, .9, V[:, 1]) * (W[:, 2] < .4); q = (ax - .75, V[:, 1] - 1.75, V[:, 2] - 4.7); k1 = np.exp(-(q[0] ** 2 * 1.6 + q[1] ** 2 * .9 + q[2] ** 2 * .75)) * up; q = (ax - 2.05, V[:, 1] - 1.45, V[:, 2] - 3.3); k2 = np.exp(-(q[0] ** 2 * 1.3 + q[1] ** 2 * 1.1 + q[2] ** 2 * .9)) * up
    db = np.stack([-np.sign(V[:, 0]) * k1 * .05, k1 * .24 - k2 * .17, k1 * .05], 1) * sk[:, None]; m = K == 1; db[m] += dl[m] * .09
    c = np.array((.55, .62, 8.45)); q = np.stack([ax - c[0], V[:, 1] - c[1], V[:, 2] - c[2]], 1); k = np.exp(-(q ** 2).sum(1) * 7) * up * sk; dn = np.stack([np.sign(V[:, 0]) * k * .15, k * .09, -k * .03], 1)
    lim = lambda d: np.where(np.abs(d).max(1, keepdims=True) < 1.5e-3, 0, d)
    np.savez(f'{OUT}/low.npz', V=V, N=N, UV=U.astype(np.float32), F=F, W=W.astype(np.float32), K=K, st=St, g=Gr, size=S, m_lid_close=lim(dl), m_brow_sad=lim(db), m_nostril_flare=lim(dn), rimV=v[r], rimN=normals(v, f)[r]); log('saved', len(V), len(F), 'atlas', S, 'morph verts', [(np.abs(d).max(1) > 1.5e-3).sum() for d in (dl, db, dn)])
if __name__ == '__main__': main(int(sys.argv[1]) if len(sys.argv) > 1 else 100000)
