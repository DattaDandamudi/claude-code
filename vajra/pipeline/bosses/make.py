"""Digital clay -> game mesh -> one atlas -> baked maps, for a boss.
    python make.py sculpt|mesh <boss> [part ..]   [q=1.0 voxel scale]
    python make.py atlas <boss>                   xatlas, LOD1
    python make.py bake <boss> [size]
Every step but sculpt takes lod=1: a far mesh of a fifth of the triangles with its own small atlas.
Parts come from <boss>.py: PARTS name -> (sculptor, voxel, triangles, texel density, bone, mirrored)."""
import sys, os, time, subprocess, importlib
from clay import *
from cfg import *
VOL, OUT = f'{TMP}/vol', f'{TMP}/out'; t00 = time.time(); log = lambda *a: print(f'[{time.time() - t00:6.1f}]', *a, flush=True)
src = lambda b: importlib.import_module(b)
def stale(q, *p): return not os.path.exists(q) or any(os.path.exists(x) and os.path.getmtime(x) > os.path.getmtime(q) for x in p)

LOD = ''; RATIO = .185                                                            # file suffix of the level being made, and the far mesh's share of triangles
def sculpt(b, n, q=1.):
    from scipy.ndimage import label
    fn, h, tris, den, bone, mir = src(b).PARTS[n]; t = time.time(); v = fn(h * q); D = v.D
    for a in range(3):                                                                            # close the form where it meets the edge of the volume
        for e in (0, -1): s = [slice(None)] * 3; s[a] = e; D[tuple(s)] = np.maximum(D[tuple(s)], v.h * .5)
    L, k = label(D < 0); c = np.bincount(L.ravel()); c[0] = 0; dead = np.isin(L, np.where(c < max(12, c.max() * .0002))[0]) & (L > 0); D[dead] = v.h * .6; v.save(f'{VOL}/{b}_{n}.npz'); log(n, v.n, 'sculpted', round(time.time() - t, 1), 's, crumbs', int((c[1:] < max(12, c.max() * .0002)).sum()))
def signed(V, Fa): a, b, c = V[Fa[:, 0]], V[Fa[:, 1]], V[Fa[:, 2]]; return (a * np.cross(b, c)).sum()
def vnormals(V, Fa):
    n = np.cross(V[Fa[:, 1]] - V[Fa[:, 0]], V[Fa[:, 2]] - V[Fa[:, 0]]); N = np.zeros_like(V); [np.add.at(N, Fa[:, k], n) for k in range(3)]; return N / np.maximum(1e-12, np.linalg.norm(N, axis=1, keepdims=True))
def warp(V, c, s, a, inv=False):
    """swell space round c, so the simplifier spends triangles there (a face); inv undoes it"""
    d = V - c; r = np.linalg.norm(d, axis=1); q = np.linspace(0, 6 * s, 6000); g = q * (1 + a * np.exp(-(q / s) ** 2)); k = np.interp(r, g, q) if inv else np.interp(r, q, g); k = np.where(r > q[-1], r, k); return c + d * (k / np.maximum(r, 1e-9))[:, None]
def mesh(b, n):
    import fast_simplification as fs
    from skimage.measure import marching_cubes
    fn, h, tris, den, bone, mir = src(b).PARTS[n]; tris = tris if not LOD else max(24, int(tris * RATIO)); v = Vol.load(f'{VOL}/{b}_{n}.npz'); D = np.asarray(v.D, np.float32); V, Fa, _, _ = marching_cubes(D, 0., spacing=(v.h,) * 3, allow_degenerate=False); Fa = Fa[:, ::-1] if signed(V, Fa) < 0 else Fa; hi = len(Fa); V = V + v.lo; foc = getattr(src(b), 'FOCUS', {}).get(n); V = warp(V, *foc) if foc else V
    V1, F1 = fs.simplify(V.astype(np.float32), Fa.astype(np.int32), target_count=tris, agg=5) if hi > tris else (V.astype(np.float32), Fa); V1 = warp(V1.astype(float), *foc, inv=True).astype(np.float32) if foc else V1; a = np.linalg.norm(np.cross(V1[F1[:, 1]] - V1[F1[:, 0]], V1[F1[:, 2]] - V1[F1[:, 0]]), axis=1); F1 = F1[a > 1e-10]
    np.savez(f'{OUT}/{b}_{n}.mesh{LOD}.npz', V=V1, F=F1.astype(np.int32)); log(n, 'hi', hi, '->', len(F1), 'box', V1.min(0).round(2), V1.max(0).round(2))

def chart(b, n, T=300):
    import xatlas
    p, q = f'{OUT}/{b}_{n}.mesh{LOD}.npz', f'{OUT}/{b}_{n}.chart{LOD}.npz'; m = src(b); den = m.PARTS[n][3]
    if not stale(q, p) and float(np.load(q)['den']) == den: return
    z = np.load(p); V, Fa = z['V'], z['F']; N = vnormals(V, Fa); hid = m.hidden(n, V[Fa].mean(1), np.cross(V[Fa[:, 1]] - V[Fa[:, 0]], V[Fa[:, 2]] - V[Fa[:, 0]])) if hasattr(m, 'hidden') else np.zeros(len(Fa), bool); A = xatlas.Atlas(); parts = []
    for mm, d in ((~hid, den), (hid, den * .35)):
        if mm.any(): u, inv = np.unique(Fa[mm], return_inverse=True); parts.append(u); A.add_mesh((V[u] * d).astype(np.float32), inv.reshape(-1, 3).astype(np.uint32), N[u].astype(np.float32))
    co = xatlas.ChartOptions(); co.max_cost = 14.; co.normal_deviation_weight = .8; co.normal_seam_weight = 1.; po = xatlas.PackOptions(); po.resolution = 4096; po.padding = 2; po.texels_per_unit = T; po.create_image = False; A.generate(co, po); W, U, I, k = [], [], [], 0
    for i, u in enumerate(parts): vm, idx, uv = A[i]; W.append(u[vm]); U.append(uv * [A.width, A.height] / T); I.append(idx.astype(np.int64) + k); k += len(vm)
    np.savez(q, W=np.concatenate(W), U=np.concatenate(U).astype(np.float32), I=np.concatenate(I), den=den); log(n, 'charts', A.chart_count, 'verts', len(V), '->', k)
def atlas(b, size=4096):
    import xatlas
    m = src(b); ns = list(m.PARTS); [chart(b, n) for n in ns]; C = {n: np.load(f'{OUT}/{b}_{n}.chart{LOD}.npz') for n in ns}; area = 0
    for n in ns: U, I = C[n]['U'].astype(float), C[n]['I']; a, c = U[I[:, 1]] - U[I[:, 0]], U[I[:, 2]] - U[I[:, 0]]; area += np.abs(a[:, 0] * c[:, 1] - a[:, 1] * c[:, 0]).sum() / 2
    T = math.sqrt(size * size * .64 / area)
    while True:
        A = xatlas.Atlas(); [A.add_uv_mesh(C[n]['U'], C[n]['I'].astype(np.uint32)) for n in ns]; po = xatlas.PackOptions(); po.resolution = size; po.padding = 3 if not LOD else 2; po.texels_per_unit = T; po.bilinear = True; po.create_image = False; A.generate(pack_options=po); log('texels/m', round(T), 'sheets', A.atlas_count, A.width, A.height)
        if A.atlas_count == 1 and max(A.width, A.height) <= size: break
        T *= .965 if A.atlas_count == 1 else .93
    for i, n in enumerate(ns):
        vm, idx, uv = A[i]; z = np.load(f'{OUT}/{b}_{n}.mesh{LOD}.npz'); w = C[n]['W'][vm]; V = z['V'][w]; N = vnormals(z['V'], z['F'])[w].astype(np.float32); UV = (uv * [A.width, A.height] / size).astype(np.float32); Fa = idx.astype(np.uint32); p = f'{OUT}/{b}_{n}'
        np.savez(f'{p}.uv{LOD}.npz', V=V, N=N, UV=UV, F=Fa)

# ------------------------------------------------------------------------------------------------ bake
@njit(parallel=True, cache=True)
def _raster(UV, Fa, size, tid, bar):
    for j in prange(64):                                                                          # bands of rows, so no two threads touch a texel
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
                    if (u >= 0 and v >= 0 and w >= 0) or (u >= -g[0] and v >= -g[1] and w >= -g[2] and tid[y, x] < 0): tid[y, x] = f; bar[y, x, 0] = u; bar[y, x, 1] = v
@njit(fastmath=True, inline='always')
def _sampc(D, n, x, y, z):
    x = min(max(x, 0.), n[0] - 1.001); y = min(max(y, 0.), n[1] - 1.001); z = min(max(z, 0.), n[2] - 1.001); i, j, k = int(x), int(y), int(z); a, b, c = x - i, y - j, z - k
    return ((D[i, j, k] * (1 - c) + D[i, j, k + 1] * c) * (1 - b) + (D[i, j + 1, k] * (1 - c) + D[i, j + 1, k + 1] * c) * b) * (1 - a) + ((D[i + 1, j, k] * (1 - c) + D[i + 1, j, k + 1] * c) * (1 - b) + (D[i + 1, j + 1, k] * (1 - c) + D[i + 1, j + 1, k + 1] * c) * b) * a
@njit(parallel=True, fastmath=True, cache=True)
def _project(D, lo, h, Pt, Nm, reach, e, Q, G):
    n = D.shape
    for i in prange(len(Pt)):
        p = Pt[i]; m = Nm[i]; t = 0.; bt, bd = 0., 1e9
        for _ in range(10):
            d = _sampc(D, n, (p[0] + m[0] * t - lo[0]) / h, (p[1] + m[1] * t - lo[1]) / h, (p[2] + m[2] * t - lo[2]) / h)
            if abs(d) < bd: bd = abs(d); bt = t
            if abs(d) < h * .02: break
            t = min(reach, max(-reach, t - d * .9))
        x, y, z = (p[0] + m[0] * bt - lo[0]) / h, (p[1] + m[1] * bt - lo[1]) / h, (p[2] + m[2] * bt - lo[2]) / h; Q[i, 0] = p[0] + m[0] * bt; Q[i, 1] = p[1] + m[1] * bt; Q[i, 2] = p[2] + m[2] * bt
        gx = _sampc(D, n, x + e, y, z) - _sampc(D, n, x - e, y, z); gy = _sampc(D, n, x, y + e, z) - _sampc(D, n, x, y - e, z); gz = _sampc(D, n, x, y, z + e) - _sampc(D, n, x, y, z - e); l = math.sqrt(gx * gx + gy * gy + gz * gz)
        if l < 1e-9 or (gx * m[0] + gy * m[1] + gz * m[2]) / l < .02: G[i] = m                     # looked past an edge: keep the low normal
        else: G[i, 0] = gx / l; G[i, 1] = gy / l; G[i, 2] = gz / l
@njit(parallel=True, fastmath=True, cache=True)
def _sampN(D, lo, h, Q, R):
    n = D.shape
    for i in prange(len(Q)): R[i] = _sampc(D, n, (Q[i, 0] - lo[0]) / h, (Q[i, 1] - lo[1]) / h, (Q[i, 2] - lo[2]) / h)
def sample(D, lo, h, Q): R = np.empty(len(Q), F); _sampN(D, np.asarray(lo, float), float(h), Q.astype(F), R); return R
def fields(v, scale=1.):
    """Occlusion and curvature as blurred copies of the solid."""
    from scipy.ndimage import gaussian_filter
    out = {}; solid = np.clip(.5 - v.D / v.h, 0, 1).astype(F); g = lambda A, s, h: gaussian_filter(A, s / h, truncate=2.5, mode='nearest'); out['curv'] = (g(np.clip(v.D, -6 * v.h, 6 * v.h), .010 * scale, v.h), v.lo, v.h); cur, lo, h = solid, v.lo, v.h
    for name, s in (('o1', .010), ('o2', .030), ('o3', .09), ('o4', .24)):
        s *= scale
        while s / h > 3.2 and min(cur.shape) > 7: n = [q // 2 * 2 for q in cur.shape]; cur = cur[:n[0], :n[1], :n[2]].reshape(n[0] // 2, 2, n[1] // 2, 2, n[2] // 2, 2).mean((1, 3, 5)); lo = lo + h / 2; h *= 2
        q = int(math.ceil(2.5 * s / h)); A = np.pad(cur, q); out[name] = (g(A, s, h), lo - q * h, h, s)
    return out
def occl(f, Q, N):
    r = []
    for k in ('o1', 'o2', 'o3', 'o4'): D, lo, h, s = f[k]; r.append(1 - np.clip((sample(D, lo, h, Q + N * s) - .175) / .60, 0, 1))
    return r
def bake(b, size=4096, only=None):
    from PIL import Image
    from scipy.ndimage import distance_transform_edt
    m = src(b); paint = importlib.import_module('paint_' + b); nrm = np.zeros((size, size, 3), F); nrm[..., 2] = 1; col = np.zeros((size, size, 3), F); orm = np.zeros((size, size, 3), F); hit = np.zeros((size, size), bool); emi = None
    for n in (only or m.PARTS):
        z = np.load(f'{OUT}/{b}_{n}.uv{LOD}.npz'); V, N, UV, Fa = z['V'].astype(F), z['N'].astype(F), z['UV'].astype(np.float64), z['F'].astype(np.int64); v = Vol.load(f'{VOL}/{b}_{n}.npz'); v.D = np.asarray(v.D, F); tid = np.full((size, size), -1, np.int32); bar = np.zeros((size, size, 2), F); _raster(UV, Fa, size, tid, bar); yy, xx = np.where(tid >= 0); f = tid[yy, xx]; c = bar[yy, xx]; w = np.column_stack([c, 1 - c.sum(1)])[:, :, None]; del tid, bar
        Pt = (V[Fa[f]] * w).sum(1).astype(F); Nm = (N[Fa[f]] * w).sum(1).astype(F); Nm /= np.maximum(1e-9, np.linalg.norm(Nm, axis=1, keepdims=True)); Q = np.empty_like(Pt); G = np.empty_like(Pt); _project(v.D, v.lo, v.h, Pt, Nm, v.h * 5 if not LOD else .035, .8, Q, G); fl = fields(v); oc = occl(fl, Q, G); cu = sample(*fl['curv'], Q) / .010; del fl; K = paint.paint(n, Q, G, oc, cu); G = K['normal']
        e1, e2 = V[Fa[:, 1]] - V[Fa[:, 0]], V[Fa[:, 2]] - V[Fa[:, 0]]; d1, d2 = UV[Fa[:, 1]] - UV[Fa[:, 0]], UV[Fa[:, 2]] - UV[Fa[:, 0]]; e1, e2, d1, d2 = e1[f], e2[f], d1[f].astype(F), d2[f].astype(F)           # three.js's derivative frame, exactly
        a, c = np.cross(e2, Nm), np.cross(Nm, e1); sg = np.sign((np.cross(e1, e2) * Nm).sum(1, keepdims=True)); Tu = (a * d1[:, :1] + c * d2[:, :1]) * sg; Tv = -(a * d1[:, 1:] + c * d2[:, 1:]) * sg; q = np.sqrt(np.maximum((Tu ** 2).sum(1), (Tv ** 2).sum(1)))[:, None] + 1e-20; Tu /= q; Tv /= q
        det = np.cross(Tu, Tv); dd = (det * Nm).sum(1); dd = np.where(np.abs(dd) < .05, .05 * np.sign(dd + 1e-9), dd); ts = np.stack([(np.cross(Tv, Nm) * G).sum(1) / dd, (np.cross(Nm, Tu) * G).sum(1) / dd, (det * G).sum(1) / dd], 1); ts[:, 2] = np.maximum(ts[:, 2], .08); ts /= np.linalg.norm(ts, axis=1, keepdims=True)
        nrm[yy, xx] = ts; col[yy, xx] = K['color']; orm[yy, xx] = np.stack([K['ao'], K['rough'], K['metal']], 1); hit[yy, xx] = True
        if 'emit' in K: emi = np.zeros((size, size), F) if emi is None else emi; emi[yy, xx] = K['emit']
        log(n, len(yy), 'texels')
    i = distance_transform_edt(~hit, return_distances=False, return_indices=True); nrm, col, orm = (A[i[0], i[1]] for A in (nrm, col, orm)); srgb = np.where(col < .0031308, col * 12.92, 1.055 * np.maximum(col, 1e-6) ** (1 / 2.4) - .055); log('fill', round(float(hit.mean()), 3), 'mean albedo', col[hit].mean(0).round(3), 'orm', orm[hit].mean(0).round(3))
    if emi is not None: e = emi[i[0], i[1]]; Image.fromarray((np.clip(np.stack([e ** .55, e ** .8, e ** 1.15], -1), 0, 1) * 255 + .5).astype(np.uint8)).save(f'{OUT}/{b}_emi{LOD}.png', compress_level=1)
    for k, A in (('nrm', nrm * .5 + .5), ('col', srgb), ('orm', orm)): Image.fromarray((np.clip(A, 0, 1) * 255 + .5).astype(np.uint8)).save(f'{OUT}/{b}_{k}{LOD}.png', compress_level=1)
if __name__ == '__main__':
    k, b, *a = sys.argv[1:]; kw = dict(x.split('=') for x in a if '=' in x); a = [x for x in a if '=' not in x]; LOD = kw.pop('lod', '').replace('0', '')
    if k == 'sculpt':
        for n in (a or src(b).PARTS): sculpt(b, n, float(kw.get('q', 1))); mesh(b, n)
    elif k == 'mesh': [mesh(b, n) for n in (a or src(b).PARTS)]
    elif k == 'atlas': atlas(b, *(int(x) for x in a))
    elif k == 'bake': bake(b, *(int(x) for x in a))
    elif k == 'tex': [(f(f'{OUT}/{b}_{n}.png'), log('texture', n)) for n, f in src(b).TEXTURES.items() if not a or n in a]
