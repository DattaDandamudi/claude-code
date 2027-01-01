"""Finished sculpts -> game meshes -> atlases -> baked maps.
    python make.py sculpt <piece ..>      final-resolution clay, cached in $STATUES_TMP/final (slow: minutes each)
    python make.py mesh <piece ..>        decimated LOD0, collider
    python make.py atlas a|b              xatlas charts packed into one 4K sheet, LOD1 and LOD2 (lods.mjs)
    python make.py bake a|b [size]        normal, colour, AO-roughness-metal; then pack.py writes the GLB"""
import sys, os, json, time, subprocess, importlib
from clay import *
import run
TMP = run.TMP; OUT = f'{TMP}/final'; os.makedirs(OUT, exist_ok=True); HERE = os.path.dirname(os.path.abspath(__file__))
# piece: module, voxel, LOD0 triangles, sheet, texel density, plane behind which a relief is only ever a wall, tone
P = {'elephant_guard': ('elephant', .0070, 46000, 'a', 1.0, None, 'stone'), 'lion_yali': ('lion', .0060, 50000, 'a', 1.1, None, 'stone'), 'makara_head': ('makara', .0060, 32000, 'a', 1.1, None, 'stone'), 'kirtimukha_panel': ('kirtimukha', .0060, 38000, 'a', 1.1, -.24, 'stone'),
     'dvarapala_relief': ('dvarapala', .0046, 48000, 'a', 1.15, -.34, 'stone'), 'lotus_pedestal': ('lotus', .0060, 18000, 'a', 1.0, None, 'stone'), 'rishi_seated_embers': ('rishi', .0042, 40000, 'b', 2.7, None, 'ash'), 'serpent_relief': ('serpent', .0080, 42000, 'b', .85, -.20, 'stone'),
     'indra_relief': ('indra', .0062, 49000, 'b', .95, -.30, 'stone'), 'tvashtr_face': ('tvashtr', .0300, 50000, 'b', .32, -2.35, 'rock')}


def sculpt(n):
    mod, h, *_ = P[n]; m = importlib.import_module(mod); t = time.time(); v = m.sculpt(h); v = m.finish(v)
    from scipy.ndimage import label                                                               # nothing may float
    L, k = label(v.D < 0); c = np.bincount(L.ravel()); c[0] = 0; big = c.argmax(); dead = np.isin(L, np.where(c < c[big] * .004)[0]) & (L > 0); v.D[dead] = v.h * .6; L, k2 = label(v.D > 0); c = np.bincount(L.ravel()); c[0] = 0; c[L[0, -1, -1]] = 0; v.D[(L > 0) & (c[L] > 0) & (L != L[0, -1, -1]) & (c[L] < 4e5)] = -v.h * .6; print(n, 'islands removed', k - 1, 'bubbles filled', k2 - 1, flush=True)      # nor may air be locked inside
    ex = {f'x_{i}_{j}': a for i, q in enumerate(getattr(m, 'EXTRA', {}).get('cracks', [])) for j, a in enumerate(q)}; ex |= {k: a for k, a in getattr(m, 'EXTRA', {}).items() if k != 'cracks'}; v.save(f'{OUT}/{n}.npz', **ex); print(n, v.n, 'sculpted', round(time.time() - t), 's', flush=True)


def mesh(n):
    import fast_simplification as fs
    from skimage.measure import marching_cubes
    v = Vol.load(f'{OUT}/{n}.npz'); D = v.D; tris = P[n][2]; t = time.time()
    for a in range(3):                                                                            # close the form where it meets the edge of the volume
        for e in (0, -1): s = [slice(None)] * 3; s[a] = e; D[tuple(s)] = np.maximum(D[tuple(s)], v.h * .5)
    V, Fa, _, _ = marching_cubes(D, 0., spacing=(v.h,) * 3, allow_degenerate=False); Fa = Fa[:, ::-1] if signed(V, Fa) < 0 else Fa; V = V + v.lo; hi = len(Fa)
    V1, F1 = fs.simplify(V.astype(np.float32), Fa.astype(np.int32), target_count=tris, agg=5);
    V1[:, 1] = np.maximum(V1[:, 1], 0); np.savez(f'{OUT}/{n}.mesh.npz', V=V1.astype(np.float32), F=F1); print(n, 'hi', hi, 'lod0', len(F1), 'box', V1.min(0).round(3), V1.max(0).round(3), round(time.time() - t), 's', flush=True)


def signed(V, Fa): a, b, c = V[Fa[:, 0]], V[Fa[:, 1]], V[Fa[:, 2]]; return (a * np.cross(b, c)).sum()


def vnormals(V, Fa):
    n = np.cross(V[Fa[:, 1]] - V[Fa[:, 0]], V[Fa[:, 2]] - V[Fa[:, 0]]); N = np.zeros_like(V); [np.add.at(N, Fa[:, k], n) for k in range(3)]; return N / np.maximum(1e-12, np.linalg.norm(N, axis=1, keepdims=True))


def collider(n, tris=360):
    """A plain closed hull of the form for physics: the distance field sampled coarsely, so no folds and no slivers."""
    import pyfqmr; from skimage.measure import marching_cubes; from scipy.ndimage import map_coordinates, gaussian_filter
    v = Vol.load(f'{OUT}/{n}.npz'); D = np.clip(v.D.astype(np.float32), -3 * v.h, 3 * v.h); S = (np.array(v.n) - 1) * v.h; k = min(S.max() / 30, S.min() / 5); m = (S / k).astype(int) + 1; D = gaussian_filter(D, k / v.h * .30, mode='nearest')
    g = np.meshgrid(*[np.linspace(0, v.n[a] - 1, m[a]) for a in range(3)], indexing='ij'); d = map_coordinates(D, [x.ravel() for x in g], order=1).reshape(m); d = np.pad(d, 1, constant_values=v.h * 2.); sp = S / (m - 1); V, Fa, _, _ = marching_cubes(d, 0., spacing=tuple(sp)); V = V - sp + v.lo; Fa = Fa[:, ::-1] if signed(V, Fa) < 0 else Fa
    q = pyfqmr.Simplify(); q.setMesh(V, Fa.astype(np.int32)); q.simplify_mesh(target_count=tris, aggressiveness=3, preserve_border=True, verbose=False, max_iterations=300); V, Fa = q.getMesh()[:2]; V[:, 1] = np.maximum(V[:, 1], 0); np.savez(f'{OUT}/{n}.col.npz', V=V.astype(np.float32), F=Fa.astype(np.uint32)); print(n, 'collider', len(Fa), V.min(0).round(2), V.max(0).round(2), flush=True)


FOCUS = {'dvarapala_relief': ((-.13, 3.10, .12), .40, 1.7), 'indra_relief': ((-.30, 3.24, .10), .42, 2.0), 'rishi_seated_embers': ((0, .93, .05), .19, 1.5), 'serpent_relief': ((0, 3.10, .10), .36, 1.6), 'tvashtr_face': ((0, 5.7, 1.), 2.1, 1.35),
         'lion_yali': ((0, 2.10, .40), .42, 1.25), 'kirtimukha_panel': ((0, 1.75, .2), .62, 1.25), 'elephant_guard': ((0, 1.72, 1.12), .42, 1.2)}                # faces are looked at: centre, radius, texel density there


def chart(n, T=300):
    """Unwrap one mesh: charts in metres times the piece's texel density. Cached until the mesh changes."""
    import xatlas
    p, q = f'{OUT}/{n}.mesh.npz', f'{OUT}/{n}.chart.npz'
    if os.path.exists(q) and os.path.getmtime(q) > os.path.getmtime(p): return
    mod, h, tr, sh, den, back, tone = P[n]; t = time.time(); z = np.load(p); V, Fa = z['V'], z['F']; N = vnormals(V, Fa); c = V[Fa]; fn = np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0]); ar = np.linalg.norm(fn, axis=1) / 2; hid = (fn[:, 1] < -.9 * 2 * ar) & (c[:, :, 1].max(1) < .03)
    if back is not None: hid |= (fn[:, 2] < -.8 * 2 * ar) & (c[:, :, 2].max(1) < back + .03)           # what stands on the ground or against the wall gets few texels
    A = xatlas.Atlas(); parts = []; fo = np.zeros(len(Fa), bool); fk = 1.
    if n in FOCUS: fc, fr, fk = FOCUS[n]; fo = (np.linalg.norm(c.mean(1) - np.array(fc), axis=1) < fr) & ~hid
    for m, d in ((~hid & ~fo, den), (fo, den * fk), (hid, den * .22)):
        if m.any(): u, inv = np.unique(Fa[m], return_inverse=True); parts.append(u); A.add_mesh((V[u] * d).astype(np.float32), inv.reshape(-1, 3).astype(np.uint32), N[u].astype(np.float32))
    co = xatlas.ChartOptions(); co.max_cost = 12.; co.normal_deviation_weight = .8; co.normal_seam_weight = 1.; po = xatlas.PackOptions(); po.resolution = 4096; po.padding = 2; po.texels_per_unit = T; po.create_image = False; A.generate(co, po); W, U, I, k = [], [], [], 0
    for i, u in enumerate(parts): vm, idx, uv = A[i]; W.append(u[vm]); U.append(uv * [A.width, A.height] / T); I.append(idx.astype(np.int64) + k); k += len(vm)
    np.savez(q, W=np.concatenate(W), U=np.concatenate(U).astype(np.float32), I=np.concatenate(I)); print(n, 'area', round(float(ar.sum()), 1), 'charts', A.chart_count, round(time.time() - t), 's', flush=True)


def atlas(s, size=4096):
    import xatlas
    ns = [n for n in P if P[n][3] == s and os.path.exists(f'{OUT}/{n}.mesh.npz')]; [chart(n) for n in ns]; C = {n: np.load(f'{OUT}/{n}.chart.npz') for n in ns}; area = 0
    for n in ns: U, I = C[n]['U'].astype(float), C[n]['I']; a, b = U[I[:, 1]] - U[I[:, 0]], U[I[:, 2]] - U[I[:, 0]]; area += np.abs(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]).sum() / 2
    T = math.sqrt(size * size * .62 / area)
    while True:
        A = xatlas.Atlas(); t = time.time()
        for n in ns: A.add_uv_mesh(C[n]['U'], C[n]['I'].astype(np.uint32))
        po = xatlas.PackOptions(); po.resolution = size; po.padding = 3; po.texels_per_unit = T; po.bilinear = True; po.create_image = False; A.generate(pack_options=po); print(s, 'texels/m', round(T), 'sheets', A.atlas_count, A.width, A.height, round(time.time() - t), 's', flush=True)
        if A.atlas_count == 1 and max(A.width, A.height) <= size: break
        T *= .965
    for i, n in enumerate(ns):
        vm, idx, uv = A[i]; z = np.load(f'{OUT}/{n}.mesh.npz'); w = C[n]['W'][vm]; V = z['V'][w]; N = vnormals(z['V'], z['F'])[w].astype(np.float32); UV = (uv * [A.width, A.height] / size).astype(np.float32); Fa = idx.astype(np.uint32); np.savez(f'{OUT}/{n}.uv.npz', V=V, N=N, UV=UV, F=Fa, T=T)
        for k, x in (('v', V), ('n', N), ('t', UV), ('i', Fa)): x.tofile(f'{OUT}/{n}.{k}.bin')
        lods(n)


def lods(n): r = subprocess.run(['node', f'{HERE}/lods.mjs', f'{OUT}/{n}', '.28', '.095'], capture_output=True, text=True, env={**os.environ, 'STATUES_TMP': TMP}); print(r.stdout.strip() or r.stderr[-600:], flush=True)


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
                    inside = u >= 0 and v >= 0 and w >= 0
                    if inside or (u >= -g[0] and v >= -g[1] and w >= -g[2] and tid[y, x] < 0): tid[y, x] = f; bar[y, x, 0] = u; bar[y, x, 1] = v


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


@njit(fastmath=True, inline='always')
def _sampc(D, n, x, y, z):
    x = min(max(x, 0.), n[0] - 1.001); y = min(max(y, 0.), n[1] - 1.001); z = min(max(z, 0.), n[2] - 1.001); i, j, k = int(x), int(y), int(z); a, b, c = x - i, y - j, z - k
    return ((D[i, j, k] * (1 - c) + D[i, j, k + 1] * c) * (1 - b) + (D[i, j + 1, k] * (1 - c) + D[i, j + 1, k + 1] * c) * b) * (1 - a) + ((D[i + 1, j, k] * (1 - c) + D[i + 1, j, k + 1] * c) * (1 - b) + (D[i + 1, j + 1, k] * (1 - c) + D[i + 1, j + 1, k + 1] * c) * b) * a


@njit(parallel=True, fastmath=True, cache=True)
def _sampN(D, lo, h, Q, R):
    n = D.shape
    for i in prange(len(Q)): R[i] = _sampc(D, n, (Q[i, 0] - lo[0]) / h, (Q[i, 1] - lo[1]) / h, (Q[i, 2] - lo[2]) / h)


def sample(D, lo, h, Q): R = np.empty(len(Q), F); _sampN(D, np.asarray(lo, float), float(h), Q.astype(F), R); return R


def fields(v, scale):
    """Occlusion and curvature as blurred copies of the solid: cheap, smooth and right at every scale."""
    from scipy.ndimage import gaussian_filter, zoom
    out = {}; solid = np.clip(.5 - v.D / v.h, 0, 1).astype(F); g = lambda A, s, h: gaussian_filter(A, s / h, truncate=2.5, mode='nearest')
    out['curv'] = (g(np.clip(v.D, -6 * v.h, 6 * v.h), .010 * scale, v.h), v.lo, v.h); cur, lo, h = solid, v.lo, v.h
    for name, s in (('o1', .010), ('o2', .030), ('o3', .09), ('o4', .28)):
        s *= scale
        while s / h > 3.2: n = [q // 2 * 2 for q in cur.shape]; cur = cur[:n[0], :n[1], :n[2]].reshape(n[0] // 2, 2, n[1] // 2, 2, n[2] // 2, 2).mean((1, 3, 5)); lo = lo + h / 2; h *= 2
        q = int(math.ceil(2.5 * s / h)); A = np.pad(cur, q); out[name] = (g(A, s, h), lo - q * h, h, s)
    return out


def occl(f, Q, N):
    r = []
    for k in ('o1', 'o2', 'o3', 'o4'): D, lo, h, s = f[k]; r.append(1 - np.clip((sample(D, lo, h, Q + N * s * 1.0) - .175) / .60, 0, 1))
    return r


def bake(s, size=4096):
    import paint
    from PIL import Image
    from scipy.ndimage import distance_transform_edt
    nrm = np.zeros((size, size, 3), F); col = np.zeros((size, size, 3), F); orm = np.zeros((size, size, 3), F); hit = np.zeros((size, size), bool); t = time.time()
    for n, (mod, h, tr, sh, den, back, tone) in P.items():
        if sh != s or not os.path.exists(f'{OUT}/{n}.uv.npz') or not os.path.exists(f'{OUT}/{n}.chart.npz'): continue
        z = np.load(f'{OUT}/{n}.uv.npz'); V, N, UV, Fa = z['V'].astype(F), z['N'].astype(F), z['UV'].astype(np.float64), z['F'].astype(np.int64); v = Vol.load(f'{OUT}/{n}.npz'); ex = np.load(f'{OUT}/{n}.npz'); scale = {'rock': 7.}.get(tone, 1.)
        tid = np.full((size, size), -1, np.int32); bar = np.zeros((size, size, 2), F); _raster(UV, Fa, size, tid, bar); yy, xx = np.where(tid >= 0); f = tid[yy, xx]; b = bar[yy, xx]; w = np.column_stack([b, 1 - b.sum(1)])[:, :, None]; Pt = (V[Fa[f]] * w).sum(1); Nm = (N[Fa[f]] * w).sum(1); Nm /= np.maximum(1e-9, np.linalg.norm(Nm, axis=1, keepdims=True))
        Q = np.empty_like(Pt); G = np.empty_like(Pt); _project(v.D, v.lo, v.h, Pt, Nm, v.h * 5, .8, Q, G); fl = fields(v, scale); oc = occl(fl, Q, G); cu = sample(*fl['curv'], Q) / (.010 * scale); K = paint.paint(n, tone, Q, G, oc, cu, scale, ex); G = K['normal']; del fl
        e1, e2 = V[Fa[:, 1]] - V[Fa[:, 0]], V[Fa[:, 2]] - V[Fa[:, 0]]; d1, d2 = UV[Fa[:, 1]] - UV[Fa[:, 0]], UV[Fa[:, 2]] - UV[Fa[:, 0]]; e1, e2, d1, d2 = e1[f], e2[f], d1[f].astype(F), d2[f].astype(F)           # three.js's derivative frame, exactly
        a, c = np.cross(e2, Nm), np.cross(Nm, e1); sg = np.sign((np.cross(e1, e2) * Nm).sum(1, keepdims=True)); Tu = (a * d1[:, :1] + c * d2[:, :1]) * sg; Tv = -(a * d1[:, 1:] + c * d2[:, 1:]) * sg; m = np.sqrt(np.maximum((Tu ** 2).sum(1), (Tv ** 2).sum(1)))[:, None] + 1e-20; Tu /= m; Tv /= m
        det = np.cross(Tu, Tv); dd = (det * Nm).sum(1); dd = np.where(np.abs(dd) < .05, .05 * np.sign(dd + 1e-9), dd); ts = np.stack([(np.cross(Tv, Nm) * G).sum(1) / dd, (np.cross(Nm, Tu) * G).sum(1) / dd, (det * G).sum(1) / dd], 1); ts[:, 2] = np.maximum(ts[:, 2], .08); ts /= np.linalg.norm(ts, axis=1, keepdims=True)
        nrm[yy, xx] = ts; col[yy, xx] = K['color']; orm[yy, xx] = np.stack([K['ao'], K['rough'], 0 * K['ao']], 1); hit[yy, xx] = True; print(n, len(yy), 'texels', round(time.time() - t), 's', flush=True)
        vo = occl(fields(v, scale), V, N); np.savez(f'{OUT}/{n}.vc.npz', ao=vo[2] * vo[3], burn=np.clip(V[:, 1] / V[:, 1].max(), 0, 1)) if tone == 'ash' else None
    i = distance_transform_edt(~hit, return_distances=False, return_indices=True); nrm, col, orm = (A[i[0], i[1]] for A in (nrm, col, orm)); srgb = np.where(col < .0031308, col * 12.92, 1.055 * np.maximum(col, 1e-6) ** (1 / 2.4) - .055); print('fill', round(float(hit.mean()), 3), 'mean albedo', col[hit].mean(0).round(3))
    for k, A in (('nrm', nrm * .5 + .5), ('col', srgb), ('orm', orm)): Image.fromarray((np.clip(A, 0, 1) * 255 + .5).astype(np.uint8)).save(f'{OUT}/sheet_{s}_{k}.png', compress_level=1)
    print(s, 'baked', round(time.time() - t), 's')


if __name__ == '__main__':
    k, a = sys.argv[1], sys.argv[2:]
    if k in ('sculpt', 'mesh'): [globals()[k](n) for n in (a or P)]
    elif k == 'col': [collider(n) for n in (a or P)]
    elif k == 'chart': [chart(n) for n in a]
    elif k == 'atlas': atlas(a[0], *(int(x) for x in a[1:]))
    elif k == 'bake': bake(a[0], *(int(x) for x in a[1:]))
