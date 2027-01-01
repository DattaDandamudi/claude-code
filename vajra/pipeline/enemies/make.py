"""Sculpt -> game mesh -> one atlas -> baked fields -> painted maps.     python make.py <step> <husk|brute> [options]
    mesh    low meshes of every part (body in tiles), decimated; cloths simulated
    atlas   charts packed into one sheet, LOD index lists
    bake    every texel finds its place on the fine sculpt (body in tiles): position, normal, crack depth, plate, material, occlusion, curvature
    paint   colour, normal, AO-roughness-metal, emissive sheets (paint.py)"""
import sys, os, time, subprocess, importlib
from clay import *
from cfg import *
OUT = f'{S}/final'; os.makedirs(OUT, exist_ok=True); NODE = '/tmp/claude-0/s/735038816255/scratchpad/enemies/node'
def log(*a): print(*a, flush=True)
def signed(V, Fa): a, b, c = V[Fa[:, 0]], V[Fa[:, 1]], V[Fa[:, 2]]; return (a * np.cross(b, c)).sum() / 6
def vnormals(V, Fa): n = np.cross(V[Fa[:, 1]] - V[Fa[:, 0]], V[Fa[:, 2]] - V[Fa[:, 0]]); N = np.zeros_like(V); [np.add.at(N, Fa[:, k], n) for k in range(3)]; return N / np.maximum(1e-12, np.linalg.norm(N, axis=1, keepdims=True))
def union(v, mats):
    D = v.D.copy()
    for _, o in mats:
        if o is not None: np.minimum(D, o.D, out=D)
    return D
def calm(m, v):
    """The game mesh cannot hold a crack; let the normal map do it and keep the form."""
    from scipy.ndimage import gaussian_filter
    D = np.clip(v.D, -.02, .02); k = m.soft(*(q.astype(F) for q in np.ix_(v.ax(0), v.ax(1), v.ax(2)))); c1, c2 = getattr(m, 'CALM', (.0042, .0018)); a = gaussian_filter(D, c1 / v.h, truncate=2.5); b = gaussian_filter(D, c2 / v.h, truncate=2.5); near_ = np.abs(v.D) < .012; v.D = np.where(near_, b + (a - b) * k, v.D).astype(F)
def whole(m, h, T=150, pad=9):
    """The coarse figure, evaluated in tiles on one grid."""
    n = np.ceil((m.HI - m.LO) / h).astype(int) + 1; D = np.full(n, .05, F); Sm = np.full(n, .05, np.float16)
    for i in range(0, n[0], T):
        for j in range(0, n[1], T):
            a = np.maximum(np.array([i, j, 0]) - pad, 0); b = np.minimum(np.array([i + T, j + T, n[2]]) + pad, n - 1); lo, hi = m.LO + a * h, m.LO + b * h
            if not m.occupied(lo, hi): continue
            v = m.sculpt(h, lo, hi + h * .01, low=True); gear = m.dress(v, True); calm(m, v); u = union(v, gear); i0 = np.array([i, j, 0]); i1 = np.minimum([i + T, j + T, n[2]], n); s = tuple(slice(p - q, r - q) for p, r, q in zip(i0, i1, a)); t = tuple(slice(p, r) for p, r in zip(i0, i1)); w = u[s]; D[t][:w.shape[0], :w.shape[1], :w.shape[2]] = w; Sm[t][:w.shape[0], :w.shape[1], :w.shape[2]] = np.clip(v.S[s], -.2, .2)
        log('  slab', i, '/', n[0])
    v = Vol.__new__(Vol); v.D, v.lo, v.h, v.n = D, m.LO.copy(), h, tuple(n); return v, Sm
def surface(D, lo, h, tris, warp=None, least=500):
    import fast_simplification as fs; from skimage.measure import marching_cubes; from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    D = D.copy()
    for a in range(3):
        for e in (0, -1): s = [slice(None)] * 3; s[a] = e; D[tuple(s)] = np.maximum(D[tuple(s)], h * .5)
    V, Fa, _, _ = marching_cubes(D, 0., spacing=(h,) * 3, allow_degenerate=False); Fa = Fa[:, ::-1] if signed(V, Fa) < 0 else Fa; V = V + lo; k, L = connected_components(coo_matrix((np.ones(len(Fa) * 2, bool), (np.r_[Fa[:, 0], Fa[:, 1]], np.r_[Fa[:, 1], Fa[:, 2]])), shape=(len(V),) * 2), directed=False); fl = L[Fa[:, 0]]; cn = np.bincount(fl, minlength=k); cr = np.cross(V[Fa[:, 0]], V[Fa[:, 1]]); vol = np.bincount(fl, (cr * V[Fa[:, 2]]).sum(1), minlength=k); ok = (cn > least) & (vol > 0); Fa = Fa[ok[fl]]; u, Fa = np.unique(Fa, return_inverse=True); V = V[u]; Fa = Fa.reshape(-1, 3); hi = len(Fa)
    if warp: V = warp(V, False)
    V1, F1 = fs.simplify(V.astype(np.float32), Fa.astype(np.int32), target_count=tris, agg=4); V1 = V1.astype(float); V1 = warp(V1, True) if warp else V1; a = np.linalg.norm(np.cross(V1[F1[:, 1]] - V1[F1[:, 0]], V1[F1[:, 2]] - V1[F1[:, 0]]), axis=1); F1 = F1[a > 1e-10]; log('  marched', hi, 'shells', int(ok.sum()), 'of', k, '->', len(F1)); return V1.astype(np.float32), F1
def mesh(n, only=None):
    from scipy.ndimage import gaussian_filter
    m = importlib.import_module(n)
    for p, c in m.PARTS.items():
        if (only and p != only) or 'sheet' in c: continue
        t = time.time(); out = {}
        if p == 'body': v, Sm = whole(m, c['hlow']); np.savez(f'{OUT}/{n}.low.npz', D=v.D.astype(np.float16), lo=v.lo, h=v.h); out['V'], out['F'] = surface(v.D, v.lo, v.h, c['tris'][0], m.warp); g = Vol.__new__(Vol); g.D, g.lo, g.h = Sm.astype(F), v.lo, v.h; out['depth'] = -g.at(out['V']).astype(F)
        elif c.get('fn'): v, mats, Sm = c['fn'](c['hlow'], low=True); v.D = gaussian_filter(v.D, c['calm'] / v.h, truncate=2.5) if c.get('calm') else v.D; out['V'], out['F'] = surface(union(v, mats), v.lo, v.h, c['tris'][0], least=200); out['depth'] = np.zeros(len(out['V']), F)
        for i, f in enumerate(c.get('cloth', [])): q = f(); out |= {f'P{i}': q['P'], f'st{i}': q['st'], f'keep{i}': q['keep']}
        np.savez(f'{OUT}/{n}.{p}.mesh.npz', **out); log(n, p, 'mesh', len(out.get('F', [])), round(time.time() - t), 's')
def chart(V, Fa, den):
    """Charts in metres times texel density (one value per face)."""
    import xatlas; N = vnormals(V, Fa); A = xatlas.Atlas(); parts = []
    for d in np.unique(den): q = den == d; u, inv = np.unique(Fa[q], return_inverse=True); parts.append(u); A.add_mesh((V[u] * d).astype(np.float32), inv.reshape(-1, 3).astype(np.uint32), N[u].astype(np.float32))
    co = xatlas.ChartOptions(); co.max_cost = 9.; co.normal_deviation_weight = 1.; co.normal_seam_weight = .6; po = xatlas.PackOptions(); po.resolution = 2048; po.padding = 1; po.texels_per_unit = 400; po.create_image = False; A.generate(co, po); W, U, I, k = [], [], [], 0
    for i, u in enumerate(parts): vm, idx, uv = A[i]; W.append(u[vm]); U.append(uv * [A.width, A.height] / 400); I.append(idx.astype(np.int64) + k); k += len(vm)
    return np.concatenate(W), np.concatenate(U).astype(np.float32), np.concatenate(I), A.chart_count
def grid(P, st, keep): ny, nx = P.shape[:2]; ix = np.arange(ny * nx).reshape(ny, nx); a, b, c, d = ix[:-1, :-1][keep], ix[:-1, 1:][keep], ix[1:, :-1][keep], ix[1:, 1:][keep]; Fa = np.concatenate([np.stack([a, b, c], 1), np.stack([b, d, c], 1)]); u, inv = np.unique(Fa, return_inverse=True); return u, inv.reshape(-1, 3)
def solid(V, Fa, least=16):
    """Faces that hang together with something; crumbs of a few points, left floating by the cut of a volume, go."""
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    u, inv = np.unique(np.round(V / 2e-5).astype(np.int64), axis=0, return_inverse=True); G = inv.reshape(-1)[Fa]; k, L = connected_components(coo_matrix((np.ones(len(G) * 2, bool), (np.r_[G[:, 0], G[:, 1]], np.r_[G[:, 1], G[:, 2]])), shape=(len(u),) * 2), directed=False); return np.bincount(L, minlength=k)[L[G[:, 0]]] >= least
def fray(Fa, *A, it=9):
    """The grid cuts a hem in steps; run every open edge smooth, in space and in the sheet's own plane alike."""
    E = np.sort(np.concatenate([Fa[:, [0, 1]], Fa[:, [1, 2]], Fa[:, [2, 0]]]), 1); e, c = np.unique(E, axis=0, return_counts=True); e = e[c == 1]; n = len(A[0]); d = np.bincount(e.ravel(), minlength=n).astype(float); b = d > 0; out = []
    for X in A:
        X = X.astype(float).copy()
        for k in range(it): L = np.zeros_like(X); np.add.at(L, e[:, 0], X[e[:, 1]]); np.add.at(L, e[:, 1], X[e[:, 0]]); X[b] += (L[b] / d[b][:, None] - X[b]) * (.55 if k % 3 < 2 else -.45)
        out.append(X)
    return out
def whole_sheet(A, keep):
    """Values beyond the cut edge, from the nearest thread that is still there."""
    from scipy.ndimage import distance_transform_edt
    v = np.zeros(A.shape[:2], bool)
    for a, b in ((0, 0), (0, 1), (1, 0), (1, 1)): v[a:v.shape[0] - 1 + a, b:v.shape[1] - 1 + b] |= keep
    i = distance_transform_edt(~v, return_distances=False, return_indices=True); return A[i[0], i[1]]
def sheet_dir(z, i):
    """Cloth normals pointing away from the body (up for what lies on a head)."""
    import cloth; P = z[f'P{i}']; return P, cloth.normals(P)
def atlas(n, size=2048):
    import xatlas; m = importlib.import_module(n); J = []; area = 0; t = time.time()
    for p, c in m.PARTS.items():
        if 'sheet' in c: q = c['sheet'](); J.append(dict(part=p, kind=100, V=q['V'], N=q['N'], U=(q['U'] * c.get('den', 1.)).astype(np.float32), F=q['F'], st=q['st'], tris=c['tris'])); continue
        z = np.load(f'{OUT}/{n}.{p}.mesh.npz')
        if 'V' in z: V, Fa = z['V'].astype(float), z['F']; den = m.density(p, V[Fa].mean(1), z['depth'][Fa].mean(1)) * c.get('den', 1.); W, U, I, k = chart(V, Fa, den); J.append(dict(part=p, kind=-1, V=V[W], N=vnormals(V, Fa)[W], U=U, F=I, st=np.zeros((len(W), 2)), tris=c['tris'])); log(p, 'charts', k)
        for i in range(len(c.get('cloth', []))):
            P, N = sheet_dir(z, i); u, Fa = grid(P, z[f'st{i}'], z[f'keep{i}']); st = z[f'st{i}'].reshape(-1, 2)[u]; P, N = P.reshape(-1, 3)[u], N.reshape(-1, 3)[u]; fn = np.cross(P[Fa[:, 1]] - P[Fa[:, 0]], P[Fa[:, 2]] - P[Fa[:, 0]]); Fa = Fa[:, ::-1] if (fn * N[Fa[:, 0]]).sum() < 0 else Fa; P, N, st = fray(Fa, P, N, st); J.append(dict(part=p, kind=i, V=P, N=N, U=(st * c.get('cden', .8)).astype(np.float32), F=Fa, st=st, tris=c['ctris'][i]))
    for q in J: U, I = q['U'].astype(float), q['F']; a, b = U[I[:, 1]] - U[I[:, 0]], U[I[:, 2]] - U[I[:, 0]]; q['area'] = np.abs(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]).sum() / 2; area += q['area']
    T = math.sqrt(size * size * .66 / area)
    while True:
        A = xatlas.Atlas(); [A.add_uv_mesh(q['U'], q['F'].astype(np.uint32)) for q in J]; po = xatlas.PackOptions(); po.resolution = size; po.padding = 2; po.texels_per_unit = T; po.bilinear = True; po.create_image = False; A.generate(pack_options=po)
        if A.atlas_count == 1 and max(A.width, A.height) <= size: break
        T *= .97
    log(n, 'texels/m', round(T), 'sheet', A.width, A.height, {f"{q['part']}{q['kind']}": round(q['area'], 2) for q in J}, round(time.time() - t), 's'); out = {'n': len(J), 'T': T}
    for i, q in enumerate(J):
        vm, idx, uv = A[i]; V, N, st = (q[k][vm].astype(np.float32) for k in ('V', 'N', 'st')); UV = (uv * [A.width, A.height] / size).astype(np.float32); Fa = idx.astype(np.uint32); b = f'{OUT}/{n}_{i}'
        for k, x in (('v', V), ('n', N), ('t', UV), ('i', Fa)): x.tofile(f'{b}.{k}.bin')
        a = [f'{q["tris"][0]}:.03:.3' if 0 <= q['kind'] < 100 else f'{len(Fa) + 9}:.001', f'{q["tris"][1]}:.05:.5', f'{q["tris"][2]}:.2:.2']; r = subprocess.run(['node', f'{HERE}/lods.mjs', b, *a], capture_output=True, text=True, env={**os.environ, 'ENEMY_NODE': NODE}); log(q['part'], q['kind'], r.stdout.strip() or r.stderr[-500:]); out |= {f'part{i}': q['part'], f'kind{i}': q['kind'], f'V{i}': V, f'N{i}': N, f'UV{i}': UV, f'st{i}': st, **{f'I{i}_{l}': np.fromfile(f'{b}.l{l}.bin', np.uint32).reshape(-1, 3) for l in range(3)}}
    np.savez(f'{OUT}/{n}.atlas.npz', **out)
# ------------------------------------------------------------------------------------------------ bake
@njit(parallel=True, cache=True)
def _raster(UV, Fa, size, tid, bar):
    for j in prange(64):
        y0b, y1b = j * size // 64, (j + 1) * size // 64
        for f in range(len(Fa)):
            a, b, c = UV[Fa[f, 0]] * size, UV[Fa[f, 1]] * size, UV[Fa[f, 2]] * size; y0 = max(y0b, int(min(a[1], b[1], c[1]) - 1.5)); y1 = min(y1b - 1, int(max(a[1], b[1], c[1]) + 1.5))
            if y1 < y0: continue
            x0 = max(0, int(min(a[0], b[0], c[0]) - 1.5)); x1 = min(size - 1, int(max(a[0], b[0], c[0]) + 1.5)); d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
            if abs(d) < 1e-9: continue
            g = np.array([abs(b[1] - c[1]) + abs(c[0] - b[0]), abs(c[1] - a[1]) + abs(a[0] - c[0]), abs(a[1] - b[1]) + abs(b[0] - a[0])]) / abs(d) * .5
            for y in range(y0, y1 + 1):
                for x in range(x0, x1 + 1):
                    px, py = x + .5, y + .5; u = ((b[1] - c[1]) * (px - c[0]) + (c[0] - b[0]) * (py - c[1])) / d; v = ((c[1] - a[1]) * (px - c[0]) + (a[0] - c[0]) * (py - c[1])) / d; w = 1 - u - v
                    inside = u >= 0 and v >= 0 and w >= 0
                    if inside or (u >= -g[0] and v >= -g[1] and w >= -g[2] and tid[y, x] < 0): tid[y, x] = f; bar[y, x, 0] = u; bar[y, x, 1] = v
@njit(fastmath=True, inline='always')
def _sc(D, n, x, y, z):
    x = min(max(x, 0.), n[0] - 1.001); y = min(max(y, 0.), n[1] - 1.001); z = min(max(z, 0.), n[2] - 1.001); i, j, k = int(x), int(y), int(z); a, b, c = x - i, y - j, z - k
    return ((D[i, j, k] * (1 - c) + D[i, j, k + 1] * c) * (1 - b) + (D[i, j + 1, k] * (1 - c) + D[i, j + 1, k + 1] * c) * b) * (1 - a) + ((D[i + 1, j, k] * (1 - c) + D[i + 1, j, k + 1] * c) * (1 - b) + (D[i + 1, j + 1, k] * (1 - c) + D[i + 1, j + 1, k + 1] * c) * b) * a
@njit(parallel=True, fastmath=True, cache=True)
def _project(D, lo, h, Pt, Nm, rin, rout, e, Q, G):
    """From the low surface to the fine one: outward if buried, inward (down to the floor of a crack) if above it."""
    n = D.shape
    for i in prange(len(Pt)):
        p = Pt[i]; m = Nm[i]; t = 0.; bt, bd = 0., 1e9; d = _sc(D, n, (p[0] - lo[0]) / h, (p[1] - lo[1]) / h, (p[2] - lo[2]) / h); sg = 1. if d < 0 else -1.
        for _ in range(48):
            d = _sc(D, n, (p[0] + m[0] * t - lo[0]) / h, (p[1] + m[1] * t - lo[1]) / h, (p[2] + m[2] * t - lo[2]) / h)
            if abs(d) < bd: bd = abs(d); bt = t
            if abs(d) < h * .03 or d * sg > 0: break
            t += sg * max(abs(d) * .9, h * .05)
            if t > rout or t < -rin: break
        x, y, z = (p[0] + m[0] * bt - lo[0]) / h, (p[1] + m[1] * bt - lo[1]) / h, (p[2] + m[2] * bt - lo[2]) / h; Q[i, 0] = p[0] + m[0] * bt; Q[i, 1] = p[1] + m[1] * bt; Q[i, 2] = p[2] + m[2] * bt
        gx = _sc(D, n, x + e, y, z) - _sc(D, n, x - e, y, z); gy = _sc(D, n, x, y + e, z) - _sc(D, n, x, y - e, z); gz = _sc(D, n, x, y, z + e) - _sc(D, n, x, y, z - e); l = math.sqrt(gx * gx + gy * gy + gz * gz)
        if l < 1e-9 or (gx * m[0] + gy * m[1] + gz * m[2]) / l < .02: G[i] = m
        else: G[i, 0] = gx / l; G[i, 1] = gy / l; G[i, 2] = gz / l
@njit(parallel=True, fastmath=True, cache=True)
def _sampN(D, lo, h, Q, R):
    n = D.shape
    for i in prange(len(Q)): R[i] = _sc(D, n, (Q[i, 0] - lo[0]) / h, (Q[i, 1] - lo[1]) / h, (Q[i, 2] - lo[2]) / h)
def sample(D, lo, h, Q): R = np.empty(len(Q), F); _sampN(D, np.asarray(lo, float), float(h), Q.astype(F), R); return R
def near(A, lo, h, Q): i = np.clip(np.round((Q - lo) / h).astype(int), 0, np.array(A.shape) - 1); return A[i[:, 0], i[:, 1], i[:, 2]]
def blurs(D, lo, h, sig):
    from scipy.ndimage import gaussian_filter; cur = np.clip(.5 - D / h, 0, 1).astype(F); r = []
    for s in sig:
        while s / h > 3.2: n = [q // 2 * 2 for q in cur.shape]; cur = cur[:n[0], :n[1], :n[2]].reshape(n[0] // 2, 2, n[1] // 2, 2, n[2] // 2, 2).mean((1, 3, 5)); lo = lo + h / 2; h *= 2
        q = int(math.ceil(2.5 * s / h)) if s > .03 else 0; A = np.pad(cur, q) if q else cur; r.append((gaussian_filter(A, s / h, truncate=2.5, mode='nearest'), lo - q * h, h, s))
    return r
def occl(f, Q, N): D, lo, h, s = f; return 1 - np.clip((sample(D, lo, h, Q + N * s) - .175) / .60, 0, 1)
def onto(v, mats, Pt, Nm, R, j, k, scale=1.):
    """Fill the fields of texels j from a fine volume."""
    from scipy.ndimage import gaussian_filter
    U = union(v, mats); Q = np.empty_like(Pt); G = np.empty_like(Pt); _project(U, v.lo, v.h, Pt, Nm, .016 * scale, .007 * scale, .8, Q, G); R['P'][j] = Q; R['G'][j] = G; cu = gaussian_filter(np.clip(U, -6 * v.h, 6 * v.h), .0035 * scale / v.h, truncate=2.5); R['curv'][j] = sample(cu, v.lo, v.h, Q) / (.0035 * scale); del cu; b = blurs(U, v.lo, v.h, (.006 * scale, .016 * scale)); R['o1'][j] = occl(b[0], Q, G); R['o2'][j] = occl(b[1], Q, G); R['depth'][j] = -sample(v.S, v.lo, v.h, Q)
    ds = [sample(v.D, v.lo, v.h, Q)] + [sample(o.D, v.lo, v.h, Q) for _, o in mats if o is not None]; ids = np.array([k] + [i for i, o in mats if o is not None]); R['mat'][j] = ids[np.argmin(np.stack(ds), 0)]
    if getattr(v, 'CIJ', None) is not None: C1, I1, J1, C2, I2, J2 = v.CIJ; R['c1'][j] = sample(np.minimum(C1, .05), v.lo, v.h, Q); R['c2'][j] = sample(np.minimum(C2, .05), v.lo, v.h, Q); R['plate'][j] = near(I1, v.lo, v.h, Q); R['shard'][j] = near(I2, v.lo, v.h, Q)
def bake(n, size=2048, fast=False):
    m = importlib.import_module(n); A = np.load(f'{OUT}/{n}.atlas.npz'); t = time.time(); tid = np.full((size, size), -1, np.int32); bar = np.zeros((size, size, 2), F); own = np.full((size, size), -1, np.int16); V, N, UV, ST, Fa, k = [], [], [], [], [], 0; fo = []
    for i in range(int(A['n'])): V.append(A[f'V{i}']); N.append(A[f'N{i}']); UV.append(A[f'UV{i}']); ST.append(A[f'st{i}']); q = A[f'I{i}_0'].astype(np.int64) + k; Fa.append(q); fo.append(np.full(len(q), i)); k += len(V[-1])
    V, N, UV, ST, Fa, fo = (np.concatenate(x) for x in (V, N, UV, ST, Fa, fo)); UV = UV.astype(float); _raster(UV, Fa, size, tid, bar); yy, xx = np.where(tid >= 0); f = tid[yy, xx]; b = bar[yy, xx]; w = np.column_stack([b, 1 - b.sum(1)])[:, :, None]; I = Fa[f]; Pt = (V[I] * w).sum(1).astype(F); Nm = (N[I] * w).sum(1).astype(F); Nm /= np.maximum(1e-9, np.linalg.norm(Nm, axis=1, keepdims=True)); st = (ST[I] * w).sum(1); o = fo[f]; M = len(f); log(n, 'texels', M)
    R = dict(P=Pt.copy(), G=Nm.copy(), depth=np.zeros(M, F), curv=np.zeros(M, F), mat=np.zeros(M, np.uint8), c1=np.full(M, .05, F), c2=np.full(M, .05, F), plate=np.full(M, -1, np.int16), shard=np.full(M, -1, np.int16), **{k: np.ones(M, F) for k in ('o1', 'o2', 'o3', 'o4')}); low = f'{OUT}/{n}.low.npz'; L = np.load(low) if os.path.exists(low) else None; big = blurs(L['D'].astype(F), L['lo'], float(L['h']), (.045, .15)) if L else None
    for i in range(int(A['n'])):
        p, kind = str(A[f'part{i}']), int(A[f'kind{i}']); c = m.PARTS[p]; j = np.where(o == i)[0]
        if kind == 100:
            for k_, x in c['sbake'](st[j], Pt[j], Nm[j]).items(): R[k_][j] = x
        elif kind >= 0:                                                                          # cloth: look up the fine sheet
            import cloth; from scipy.ndimage import map_coordinates; z = np.load(f'{OUT}/{n}.{p}.mesh.npz'); P, Nf = (whole_sheet(a_, z[f'keep{kind}']) for a_ in sheet_dir(z, kind)); s0 = z[f'st{kind}']; res = [s0[1, 0, 1] - s0[0, 0, 1], s0[0, 1, 0] - s0[0, 0, 0]]; co = [(st[j, 1] - s0[0, 0, 1]) / res[0], (st[j, 0] - s0[0, 0, 0]) / res[1]]; get = lambda A_: np.stack([map_coordinates(A_[..., a], co, order=1, mode='nearest') for a in range(A_.shape[2])], 1).astype(F)
            G = get(Nf); G *= np.sign((G * Nm[j]).sum(1, keepdims=True) + 1e-9); R['G'][j] = G / np.linalg.norm(G, axis=1, keepdims=True); R['P'][j] = get(P); lap = np.zeros_like(P); lap[2:-2, 2:-2] = (P[4:, 2:-2] + P[:-4, 2:-2] + P[2:-2, 4:] + P[2:-2, :-4]) / 4 - P[2:-2, 2:-2]; cv = -(get(lap) * R['G'][j]).sum(1) / .012; R['curv'][j] = cv; R['o1'][j] = R['o2'][j] = np.clip(.85 + cv * .8, .25, 1); R['mat'][j] = m.CLOTH; z2 = np.zeros_like(P[..., :1]); dist = edge_dist(z[f'keep{kind}'], P.shape[:2]) * res[0]; R['c1'][j] = get(dist[..., None])[:, 0]; R['depth'][j] = 0
        elif p == 'body':
            T = c.get('tile', .24); cell = np.floor((Pt[j] - m.LO) / T).astype(int); key = cell[:, 0] * 10000 + cell[:, 1] * 100 + cell[:, 2] * 0; ks, cn = np.unique(key, return_counts=True)
            for q, (kk, cnt) in enumerate(zip(ks, cn)):
                jj = j[key == kk]; ck = f'{OUT}/{n}.tile{kk}.npz'                                    # each tile is kept, so a bake that is stopped goes on from there
                if os.path.exists(ck) and os.path.getmtime(ck) > os.path.getmtime(f'{OUT}/{n}.atlas.npz'):
                    s_ = np.load(ck)
                    if len(s_['P']) == cnt: [R[k_].__setitem__(jj, s_[k_]) for k_ in s_.files]; continue
                lo, hi = Pt[jj].min(0) - .030, Pt[jj].max(0) + .030; h = m.fine(Pt[jj].mean(0)) * (2.2 if fast else 1); t1 = time.time(); v = m.sculpt(h, lo, hi); mats = m.dress(v); onto(v, mats, Pt[jj], Nm[jj], R, jj, m.CLAY); np.savez(ck, **{k_: a_[jj] for k_, a_ in R.items()}); log('  tile', q + 1, '/', len(ks), v.n, cnt, round(time.time() - t1), 's'); v = mats = None
        else: v, mats, Sm = c['fn'](c['h'] * (1.8 if fast else 1)); mats = [(a, b) for a, b in mats]; v.S = Sm; onto(v, mats, Pt[j], Nm[j], R, j, mats[0][0])
        if c.get('space', 'body') == 'body': R['o3'][j] = occl(big[0], R['P'][j], R['G'][j]); R['o4'][j] = occl(big[1], R['P'][j], R['G'][j])
        log(n, p, kind, len(j), round(time.time() - t), 's')
    if hasattr(m, 'stone_id'): j = np.where(R['mat'] == m.STONE)[0]; R['shard'][j] = m.stone_id(R['P'][j]) if len(j) else 0; w_ = np.isin(o[j], [i for i in range(int(A['n'])) if str(A[f'part{i}']) == 'weapon']); R['shard'][j[w_]] = getattr(m, 'MACE', 0)
    np.savez(f'{OUT}/{n}.tex.npz', yy=yy.astype(np.int16), xx=xx.astype(np.int16), f=f, own=o.astype(np.int8), Nm=Nm, Pt=Pt, st=st.astype(F), V=V, N=N, UV=UV, Fa=Fa, parts=np.array([str(A[f'part{i}']) for i in range(int(A['n']))]), kinds=np.array([int(A[f'kind{i}']) for i in range(int(A['n']))]), size=size, T=A['T'], **R); log(n, 'baked', round(time.time() - t), 's')
def edge_dist(keep, shape):
    from scipy.ndimage import distance_transform_edt; full = np.zeros(shape, bool); full[1:-1, 1:-1] = keep[:-1, :-1] & keep[1:, :-1] & keep[:-1, 1:] & keep[1:, 1:]; return distance_transform_edt(full)
def tangent(z, G):
    """World normals -> tangent space of three.js's derivative frame (and of MikkTSpace within a hair)."""
    V, UV, Fa, f, Nm = z['V'], z['UV'], z['Fa'], z['f'], z['Nm']; e1, e2 = V[Fa[:, 1]] - V[Fa[:, 0]], V[Fa[:, 2]] - V[Fa[:, 0]]; d1, d2 = UV[Fa[:, 1]] - UV[Fa[:, 0]], UV[Fa[:, 2]] - UV[Fa[:, 0]]; e1, e2, d1, d2 = e1[f], e2[f], d1[f].astype(F), d2[f].astype(F)
    a, c = np.cross(e2, Nm), np.cross(Nm, e1); sg = np.sign((np.cross(e1, e2) * Nm).sum(1, keepdims=True)); Tu = (a * d1[:, :1] + c * d2[:, :1]) * sg; Tv = -(a * d1[:, 1:] + c * d2[:, 1:]) * sg; m = np.sqrt(np.maximum((Tu ** 2).sum(1), (Tv ** 2).sum(1)))[:, None] + 1e-20; Tu /= m; Tv /= m
    det = np.cross(Tu, Tv); dd = (det * Nm).sum(1); dd = np.where(np.abs(dd) < .05, .05 * np.sign(dd + 1e-9), dd); ts = np.stack([(np.cross(Tv, Nm) * G).sum(1) / dd, (np.cross(Nm, Tu) * G).sum(1) / dd, (det * G).sum(1) / dd], 1); ts[:, 2] = np.maximum(ts[:, 2], .10); return ts / np.linalg.norm(ts, axis=1, keepdims=True)
def paint(n):
    import paint as pt; from PIL import Image; from scipy.ndimage import distance_transform_edt
    t = time.time(); z = np.load(f'{OUT}/{n}.tex.npz'); z = {k: z[k] for k in z.files}; nil = ~(np.linalg.norm(z['Nm'], axis=1) > .5); z['Nm'][nil] = [0, 1, 0]; bad = ~(np.linalg.norm(z['G'], axis=1) > .5); z['G'][bad] = z['Nm'][bad]; size = int(z['size']); K = pt.paint(n, z); np.save(f'{OUT}/{n}.gn.npy', K['normal'].astype(np.float16)); nr = tangent(z, K['normal']); hit = np.zeros((size, size), bool); yy, xx = z['yy'].astype(int), z['xx'].astype(int); hit[yy, xx] = True; i = distance_transform_edt(~hit, return_distances=False, return_indices=True); s = lambda c: np.where(c < .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-6) ** (1 / 2.4) - .055)
    for k, A in (('col', s(K['color'])), ('nrm', nr * .5 + .5), ('arm', np.stack([K['ao'], K['rough'], K['metal']], 1)), ('emi', s(K['emissive']))): M = np.zeros((size, size, 3), F); M[yy, xx] = A; Image.fromarray((np.clip(M[i[0], i[1]], 0, 1) * 255 + .5).astype(np.uint8)).save(f'{OUT}/{n}_{k}.png', compress_level=1)
    log(n, 'painted; cover', round(float(hit.mean()), 3), 'albedo by material', {int(q): K['color'][z['mat'] == q].mean(0).round(3).tolist() for q in np.unique(z['mat'])}, round(time.time() - t), 's')
if __name__ == '__main__':
    k, n, a = sys.argv[1], sys.argv[2], sys.argv[3:]
    if k == 'mesh': mesh(n, *a)
    elif k == 'bake': bake(n, fast='fast' in a)
    else: globals()[k](n)
