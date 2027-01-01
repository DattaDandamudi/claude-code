"""Digital clay: a dense signed-distance volume with numba kernels, for sculpting statues by script.
Axes X right, Y up, Z to the viewer, metres. Negative inside.  Vol.ell/stroke/balls/lathe/extrude/field add, cut, emboss; from_mesh voxelises
a triangle mesh with winding-number signs; render() ray-marches the volume directly so a sculpt can be judged without meshing it."""
import numpy as np, math, os
from numba import njit, prange, set_num_threads
set_num_threads(int(os.environ.get('CLAY_THREADS', '3')))
ADD, CUT, EMB, AND, RAW = 0, 1, 2, 3, 4
F = np.float32
unit = lambda v: np.asarray(v, float) / max(1e-12, np.linalg.norm(v))


def rot(axis, deg):
    a = unit(axis); t = math.radians(deg); c, s = math.cos(t), math.sin(t); x, y, z = a
    return np.array([[c + x * x * (1 - c), x * y * (1 - c) - z * s, x * z * (1 - c) + y * s], [y * x * (1 - c) + z * s, c + y * y * (1 - c), y * z * (1 - c) - x * s], [z * x * (1 - c) - y * s, z * y * (1 - c) + x * s, c + z * z * (1 - c)]])


def frame(z, y=(0, 1, 0)):
    """Columns x,y,z of a frame whose z is given and whose y leans to y."""
    z = unit(z); y = np.asarray(y, float); y = y - z * (y @ z)
    if np.linalg.norm(y) < 1e-6: y = np.array([1., 0, 0]) - z * z[0]
    y = unit(y); return np.stack([np.cross(y, z), y, z], 1)


@njit(inline='always')
def _blend(D, d, k, op, amt):
    if op == 0:
        if k < 1e-6: return d if d < D else D
        h = k - abs(D - d)
        return min(D, d) - (h * h / (4 * k) if h > 0 else 0.0)
    if op == 1:
        d = -d
        if k < 1e-6: return d if d > D else D
        h = k - abs(D - d)
        return max(D, d) + (h * h / (4 * k) if h > 0 else 0.0)
    if op == 2:                                   # push the surface out by amt inside the shape, k = softness of the edge
        t = (-d) / k if k > 1e-6 else (1.0 if d < 0 else 0.0)
        if t <= 0: return D
        if t > 1: t = 1.0
        return D - amt * t * t * (3 - 2 * t)
    if op == 3:
        if k < 1e-6: return d if d > D else D
        h = k - abs(D - d)
        return max(D, d) + (h * h / (4 * k) if h > 0 else 0.0)
    return d


@njit(parallel=True, fastmath=True, cache=True)
def _ell(D, lo, h, i0, i1, c, r, A, k, op, amt):
    for i in prange(i0[0], i1[0]):
        X = lo[0] + i * h - c[0]
        for j in range(i0[1], i1[1]):
            Y = lo[1] + j * h - c[1]
            for l in range(i0[2], i1[2]):
                Z = lo[2] + l * h - c[2]
                u = X * A[0, 0] + Y * A[1, 0] + Z * A[2, 0]; v = X * A[0, 1] + Y * A[1, 1] + Z * A[2, 1]; w = X * A[0, 2] + Y * A[1, 2] + Z * A[2, 2]
                u /= r[0]; v /= r[1]; w /= r[2]; k0 = math.sqrt(u * u + v * v + w * w); u /= r[0]; v /= r[1]; w /= r[2]; k1 = math.sqrt(u * u + v * v + w * w)
                d = k0 * (k0 - 1) / k1 if k1 > 1e-9 else -min(r[0], r[1], r[2])
                D[i, j, l] = _blend(D[i, j, l], d, k, op, amt)


@njit(parallel=True, fastmath=True, cache=True)
def _stroke(D, lo, h, i0, i1, P, W, T, N, S, pad, k, op, amt, ng, ga, nb, ba, sq):
    m = len(P) - 1; ny = i1[1] - i0[1]; nz = i1[2] - i0[2]
    for i in prange(i0[0], i1[0]):
        X = lo[0] + i * h
        buf = np.full((ny, nz), 1e9, np.float32)
        for s in range(m):
            a = P[s]; b = P[s + 1]; rm = max(W[s], W[s + 1], T[s], T[s + 1]) + pad
            if X < min(a[0], b[0]) - rm or X > max(a[0], b[0]) + rm: continue
            j0 = max(i0[1], int(math.floor((min(a[1], b[1]) - rm - lo[1]) / h))); j1 = min(i1[1], int(math.ceil((max(a[1], b[1]) + rm - lo[1]) / h)) + 1)
            l0 = max(i0[2], int(math.floor((min(a[2], b[2]) - rm - lo[2]) / h))); l1 = min(i1[2], int(math.ceil((max(a[2], b[2]) + rm - lo[2]) / h)) + 1)
            abx, aby, abz = b[0] - a[0], b[1] - a[1], b[2] - a[2]; L2 = abx * abx + aby * aby + abz * abz + 1e-14; L = math.sqrt(L2); tx, ty, tz = abx / L, aby / L, abz / L
            for j in range(j0, j1):
                Y = lo[1] + j * h
                for l in range(l0, l1):
                    Z = lo[2] + l * h
                    px, py, pz = X - a[0], Y - a[1], Z - a[2]; t = (px * abx + py * aby + pz * abz) / L2; tc = 0.0 if t < 0 else (1.0 if t > 1 else t)
                    rw = W[s] + (W[s + 1] - W[s]) * tc; rt = T[s] + (T[s + 1] - T[s]) * tc
                    qx, qy, qz = px - abx * tc, py - aby * tc, pz - abz * tc; w = qx * tx + qy * ty + qz * tz
                    nx = N[s, 0] + (N[s + 1, 0] - N[s, 0]) * tc; nyy = N[s, 1] + (N[s + 1, 1] - N[s, 1]) * tc; nzz = N[s, 2] + (N[s + 1, 2] - N[s, 2]) * tc
                    e = nx * tx + nyy * ty + nzz * tz; nx -= e * tx; nyy -= e * ty; nzz -= e * tz
                    if nx * nx + nyy * nyy + nzz * nzz < 1e-4:      # normal along the path: any perpendicular will do
                        if abs(tx) < .7: nx, nyy, nzz = 1 - tx * tx, -tx * ty, -tx * tz
                        else: nx, nyy, nzz = -ty * tx, 1 - ty * ty, -ty * tz
                    e = 1 / math.sqrt(nx * nx + nyy * nyy + nzz * nzz + 1e-12); nx *= e; nyy *= e; nzz *= e
                    v = qx * nx + qy * nyy + qz * nzz; bx, by, bz = nyy * tz - nzz * ty, nzz * tx - nx * tz, nx * ty - nyy * tx; u = qx * bx + qy * by + qz * bz
                    if rw < 1e-6: rw = 1e-6
                    if rt < 1e-6: rt = 1e-6
                    if sq > 0:                      # rounded-box section (straps, bands): superellipse-like
                        au = abs(u) - (rw - rt * sq); av = abs(v) - rt * (1 - sq); mu = max(au, 0.0); mv = max(av, 0.0); d = math.sqrt(mu * mu + mv * mv + w * w) + min(max(au, av), 0.0) - rt * sq
                    else:
                        A = u / rw; B = v / rt; C = w / rw; k0 = math.sqrt(A * A + B * B + C * C); A /= rw; B /= rt; C /= rw; k1 = math.sqrt(A * A + B * B + C * C)
                        d = k0 * (k0 - 1) / k1 if k1 > 1e-9 else -min(rw, rt)
                    if ga != 0: d += ga * rt * (0.5 - 0.5 * math.cos(6.2831853 * ng * (u / rw * 0.5 + 0.5))) if abs(u) < rw else 0.0
                    if ba != 0: d += ba * rt * (1 - abs(math.sin(3.14159265 * nb * (S[s] + (S[s + 1] - S[s]) * tc))))
                    if d < buf[j - i0[1], l - i0[2]]: buf[j - i0[1], l - i0[2]] = d
        for j in range(ny):
            for l in range(nz):
                d = buf[j, l]
                if d < 1e8: D[i, i0[1] + j, i0[2] + l] = _blend(D[i, i0[1] + j, i0[2] + l], d, k, op, amt)


@njit(parallel=True, fastmath=True, cache=True)
def _balls(D, lo, h, C, R, pad, k, op, amt):
    n = D.shape
    for i in prange(n[0]):
        X = lo[0] + i * h
        for s in range(len(C)):
            r = R[s]; m = r + pad; dx = X - C[s, 0]
            if dx > m or dx < -m: continue
            j0 = max(0, int(math.floor((C[s, 1] - m - lo[1]) / h))); j1 = min(n[1], int(math.ceil((C[s, 1] + m - lo[1]) / h)) + 1)
            l0 = max(0, int(math.floor((C[s, 2] - m - lo[2]) / h))); l1 = min(n[2], int(math.ceil((C[s, 2] + m - lo[2]) / h)) + 1)
            for j in range(j0, j1):
                dy = lo[1] + j * h - C[s, 1]
                for l in range(l0, l1):
                    dz = lo[2] + l * h - C[s, 2]; d = math.sqrt(dx * dx + dy * dy + dz * dz) - r
                    D[i, j, l] = _blend(D[i, j, l], d, k, op, amt)


@njit(fastmath=True)
def _poly2(x, y, V):
    """Signed distance to a closed 2D polygon."""
    n = len(V); d = 1e18; s = 1.0; j = n - 1
    for i in range(n):
        ex, ey = V[j, 0] - V[i, 0], V[j, 1] - V[i, 1]; wx, wy = x - V[i, 0], y - V[i, 1]; t = (wx * ex + wy * ey) / (ex * ex + ey * ey + 1e-18); t = 0.0 if t < 0 else (1.0 if t > 1 else t)
        bx, by = wx - ex * t, wy - ey * t; q = bx * bx + by * by
        if q < d: d = q
        c1 = y >= V[i, 1]; c2 = y < V[j, 1]; c3 = ex * wy > ey * wx
        if (c1 and c2 and c3) or (not c1 and not c2 and not c3): s = -s
        j = i
    return s * math.sqrt(d)


@njit(parallel=True, fastmath=True, cache=True)
def _prof(D, lo, h, i0, i1, c, A, V, mode, hz, rd, lobes, la, lp, lsharp, k, op, amt):
    for i in prange(i0[0], i1[0]):
        X = lo[0] + i * h - c[0]
        for j in range(i0[1], i1[1]):
            Y = lo[1] + j * h - c[1]
            for l in range(i0[2], i1[2]):
                Z = lo[2] + l * h - c[2]
                u = X * A[0, 0] + Y * A[1, 0] + Z * A[2, 0]; v = X * A[0, 1] + Y * A[1, 1] + Z * A[2, 1]; w = X * A[0, 2] + Y * A[1, 2] + Z * A[2, 2]
                if mode == 0:                       # lathe about local y; lobes flute the radius
                    r = math.sqrt(u * u + w * w)
                    if la != 0:
                        q = 0.5 + 0.5 * math.cos(lobes * math.atan2(u, w) + lp); r = r * (1 + la * (1 - q ** lsharp))
                    d = _poly2(r, v, V) - rd
                else:                               # extrude along local z
                    e = _poly2(u, v, V); f = abs(w) - (hz - rd); mu = max(e + rd, 0.0); mv = max(f, 0.0); d = min(max(e + rd, f), 0.0) + math.sqrt(mu * mu + mv * mv) - rd
                D[i, j, l] = _blend(D[i, j, l], d, k, op, amt)


@njit(parallel=True, fastmath=True, cache=True)
def _merge(D, E, k, op, amt):
    n = D.shape
    for i in prange(n[0]):
        for j in range(n[1]):
            for l in range(n[2]): D[i, j, l] = _blend(D[i, j, l], E[i, j, l], k, op, amt)


@njit(fastmath=True)
def _h3(i, j, k, s):
    n = (i * 374761393 + j * 668265263 + k * 1440662683 + s * 1274126177) & 0xffffffff; n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff
    return ((n ^ (n >> 16)) & 0xffff) / 65535.0


@njit(fastmath=True)
def vn(x, y, z, s):
    i, j, k = int(math.floor(x)), int(math.floor(y)), int(math.floor(z)); x -= i; y -= j; z -= k; x = x * x * x * (x * (x * 6 - 15) + 10); y = y * y * y * (y * (y * 6 - 15) + 10); z = z * z * z * (z * (z * 6 - 15) + 10)
    a = _h3(i, j, k, s) * (1 - x) + _h3(i + 1, j, k, s) * x; b = _h3(i, j + 1, k, s) * (1 - x) + _h3(i + 1, j + 1, k, s) * x
    c = _h3(i, j, k + 1, s) * (1 - x) + _h3(i + 1, j, k + 1, s) * x; d = _h3(i, j + 1, k + 1, s) * (1 - x) + _h3(i + 1, j + 1, k + 1, s) * x
    return ((a * (1 - y) + b * y) * (1 - z) + (c * (1 - y) + d * y) * z) * 2 - 1


@njit(fastmath=True)
def fbm(x, y, z, o, s):
    a = 0.0; g = 0.5
    for i in range(o): a += g * vn(x, y, z, s + i * 17); x = x * 2.03 + 5.1; y = y * 2.03 + 1.7; z = z * 2.03 + 9.2; g *= 0.5
    return a


@njit(parallel=True, fastmath=True)
def fbm_arr(P, f, o, s):
    r = np.empty(len(P), np.float32)
    for i in prange(len(P)): r[i] = fbm(P[i, 0] * f, P[i, 1] * f, P[i, 2] * f, o, s)
    return r


@njit(parallel=True, fastmath=True, cache=True)
def _weather(D, lo, h, amp, freq, octv, seed, chip, chipf, chipt, band):
    """Stone surface: soft fbm erosion, plus flakes that bite where a coarse noise is high."""
    n = D.shape
    for i in prange(n[0]):
        for j in range(n[1]):
            for l in range(n[2]):
                d = D[i, j, l]
                if d > band or d < -band: continue
                x, y, z = lo[0] + i * h, lo[1] + j * h, lo[2] + l * h
                e = amp * fbm(x * freq, y * freq, z * freq, octv, seed) if amp > 0 else 0.0
                if chip > 0:
                    c = fbm(x * chipf, y * chipf, z * chipf, 3, seed + 91) - chipt
                    if c > 0: e += min(chip, c * chip * 9) * (0.75 + 0.25 * vn(x * chipf * 7, y * chipf * 7, z * chipf * 7, seed + 7))
                D[i, j, l] = d + e


@njit(parallel=True, fastmath=True, cache=True)
def _gather(D, lo, h, P):
    n = D.shape; r = np.empty(len(P), np.float32)
    for q in prange(len(P)): r[q] = _samp(D, n, (P[q, 0] - lo[0]) / h, (P[q, 1] - lo[1]) / h, (P[q, 2] - lo[2]) / h)
    return r


@njit(inline='always', fastmath=True)
def _samp(D, n, x, y, z):
    x = 0.0 if x < 0 else (n[0] - 1.001 if x > n[0] - 1.001 else x); y = 0.0 if y < 0 else (n[1] - 1.001 if y > n[1] - 1.001 else y); z = 0.0 if z < 0 else (n[2] - 1.001 if z > n[2] - 1.001 else z)
    i, j, k = int(x), int(y), int(z); x -= i; y -= j; z -= k
    return (((D[i, j, k] * (1 - x) + D[i + 1, j, k] * x) * (1 - y) + (D[i, j + 1, k] * (1 - x) + D[i + 1, j + 1, k] * x) * y) * (1 - z)
            + ((D[i, j, k + 1] * (1 - x) + D[i + 1, j, k + 1] * x) * (1 - y) + (D[i, j + 1, k + 1] * (1 - x) + D[i + 1, j + 1, k + 1] * x) * y) * z)


@njit(parallel=True, fastmath=True, cache=True)
def _march(D, lo, h, O, dr, up, rt, wpx, W, H, L, fov, eye, ld):
    n = D.shape; im = np.zeros((H, W, 3), np.float32); hi = lo + (np.array(n) - 1) * h; big = 3.0 * h
    def_l = L
    for py in prange(H):
        for px in range(W):
            sx = (px + .5 - W / 2) * wpx; sy = (H / 2 - py - .5) * wpx
            if fov > 0: ox, oy, oz = eye[0], eye[1], eye[2]; dx, dy, dz = O[0] + rt[0] * sx + up[0] * sy - ox, O[1] + rt[1] * sx + up[1] * sy - oy, O[2] + rt[2] * sx + up[2] * sy - oz; m = 1 / math.sqrt(dx * dx + dy * dy + dz * dz); dx *= m; dy *= m; dz *= m
            else: ox, oy, oz = O[0] + rt[0] * sx + up[0] * sy - dr[0] * def_l, O[1] + rt[1] * sx + up[1] * sy - dr[1] * def_l, O[2] + rt[2] * sx + up[2] * sy - dr[2] * def_l; dx, dy, dz = dr[0], dr[1], dr[2]
            t0 = 0.0; t1 = 1e9
            for a in range(3):
                o = (ox, oy, oz)[a]; d = (dx, dy, dz)[a]
                if abs(d) < 1e-9:
                    if o < lo[a] or o > hi[a]: t1 = -1.0
                    continue
                u = (lo[a] - o) / d; v = (hi[a] - o) / d
                if u > v: u, v = v, u
                if u > t0: t0 = u
                if v < t1: t1 = v
            sky = 0.32 + 0.10 * (1 - py / H); im[py, px, 0] = sky * .95; im[py, px, 1] = sky; im[py, px, 2] = sky * 1.06
            if t1 <= t0: continue
            t = t0; hit = False
            while t < t1:
                d = _samp(D, n, (ox + dx * t - lo[0]) / h, (oy + dy * t - lo[1]) / h, (oz + dz * t - lo[2]) / h)
                if d < 0.02 * h: hit = True; break
                t += min(max(d * .9, .12 * h), big)
            if not hit: continue
            x, y, z = (ox + dx * t - lo[0]) / h, (oy + dy * t - lo[1]) / h, (oz + dz * t - lo[2]) / h; e = 0.8
            nx = _samp(D, n, x + e, y, z) - _samp(D, n, x - e, y, z); ny = _samp(D, n, x, y + e, z) - _samp(D, n, x, y - e, z); nz = _samp(D, n, x, y, z + e) - _samp(D, n, x, y, z - e); m = 1 / math.sqrt(nx * nx + ny * ny + nz * nz + 1e-20); nx *= m; ny *= m; nz *= m
            ao = 0.0; w = 1.0; tot = 0.0
            for s in range(1, 9):
                q = s * s * 0.45 + 1.0; dd = _samp(D, n, x + nx * q, y + ny * q, z + nz * q) / h; ao += w * max(0.0, min(1.0, dd / q)); tot += w; w *= .86
            ao = (ao / tot) ** 1.3
            nl = nx * ld[0] + ny * ld[1] + nz * ld[2]; sh = 0.0
            if nl > 0:
                sh = 1.0; q = 2.0
                for s in range(500):
                    xx, yy, zz = x + nx * 1.2 + ld[0] * q, y + ny * 1.2 + ld[1] * q, z + nz * 1.2 + ld[2] * q
                    if xx < 0 or yy < 0 or zz < 0 or xx > n[0] - 1 or yy > n[1] - 1 or zz > n[2] - 1: break
                    dd = _samp(D, n, xx, yy, zz) / h; sh = min(sh, 14 * dd / q + .0)
                    if sh < .01: sh = 0.0; break
                    q += min(max(dd * .9, .5), 3.0)
                sh = max(0.0, sh)
            hx, hy, hz = ld[0] - dx, ld[1] - dy, ld[2] - dz; m = 1 / math.sqrt(hx * hx + hy * hy + hz * hz); sp = max(0.0, (nx * hx + ny * hy + nz * hz) * m) ** 24 * .10
            fill = 0.5 + 0.5 * ny; rim = max(0.0, -nx * ld[0] * .6 - nz * .25 + ny * .2) * .35
            for a in range(3):
                key = (1.05, .96, .84)[a]; amb = (.20, .23, .28)[a]; gnd = (.10, .09, .075)[a]
                im[py, px, a] = .62 * (key * nl * sh * 1.5 if nl > 0 else 0.0) + ao * .62 * ((amb * fill + gnd * (1 - fill)) * 1.7 + rim * amb) + (sp * sh if nl > 0 else 0.0)
    return im


# ---------------------------------------------------------------------------------------------------------------- mesh -> volume
@njit(parallel=True, fastmath=True, cache=True)
def _splat(D, lo, h, V, Fa, band, order, start):
    """Unsigned distance to triangles inside a band. Triangles are bucketed by x slab so slabs can run in parallel."""
    n = D.shape
    for i in prange(n[0]):
        X = lo[0] + i * h
        for q in range(start[i], start[i + 1]):
            f = order[q]; a = V[Fa[f, 0]]; b = V[Fa[f, 1]]; c = V[Fa[f, 2]]
            j0 = max(0, int(math.floor((min(a[1], b[1], c[1]) - band - lo[1]) / h))); j1 = min(n[1], int(math.ceil((max(a[1], b[1], c[1]) + band - lo[1]) / h)) + 1)
            l0 = max(0, int(math.floor((min(a[2], b[2], c[2]) - band - lo[2]) / h))); l1 = min(n[2], int(math.ceil((max(a[2], b[2], c[2]) + band - lo[2]) / h)) + 1)
            abx, aby, abz = b[0] - a[0], b[1] - a[1], b[2] - a[2]; acx, acy, acz = c[0] - a[0], c[1] - a[1], c[2] - a[2]
            nx, ny, nz = aby * acz - abz * acy, abz * acx - abx * acz, abx * acy - aby * acx; nn = nx * nx + ny * ny + nz * nz
            for j in range(j0, j1):
                Y = lo[1] + j * h
                for l in range(l0, l1):
                    Z = lo[2] + l * h; apx, apy, apz = X - a[0], Y - a[1], Z - a[2]
                    pl = (apx * nx + apy * ny + apz * nz)
                    if nn > 1e-24 and pl * pl > nn * D[i, j, l] * D[i, j, l]: continue
                    d1 = abx * apx + aby * apy + abz * apz; d2 = acx * apx + acy * apy + acz * apz
                    bpx, bpy, bpz = X - b[0], Y - b[1], Z - b[2]; d3 = abx * bpx + aby * bpy + abz * bpz; d4 = acx * bpx + acy * bpy + acz * bpz
                    cpx, cpy, cpz = X - c[0], Y - c[1], Z - c[2]; d5 = abx * cpx + aby * cpy + abz * cpz; d6 = acx * cpx + acy * cpy + acz * cpz
                    vc = d1 * d4 - d3 * d2; vb = d5 * d2 - d1 * d6; va = d3 * d6 - d5 * d4
                    if d1 <= 0 and d2 <= 0: v, w = 0.0, 0.0
                    elif d3 >= 0 and d4 <= d3: v, w = 1.0, 0.0
                    elif vc <= 0 and d1 >= 0 and d3 <= 0: v, w = d1 / (d1 - d3 + 1e-30), 0.0
                    elif d6 >= 0 and d5 <= d6: v, w = 0.0, 1.0
                    elif vb <= 0 and d2 >= 0 and d6 <= 0: v, w = 0.0, d2 / (d2 - d6 + 1e-30)
                    elif va <= 0 and (d4 - d3) >= 0 and (d5 - d6) >= 0: w = (d4 - d3) / ((d4 - d3) + (d5 - d6) + 1e-30); v = 1 - w
                    else: g = 1 / (va + vb + vc); v, w = vb * g, vc * g
                    ex, ey, ez = apx - abx * v - acx * w, apy - aby * v - acy * w, apz - abz * v - acz * w; d = math.sqrt(ex * ex + ey * ey + ez * ez)
                    if d < D[i, j, l]: D[i, j, l] = d


@njit(cache=True)
def _wind(n, lo, h, V, Fa, sg):
    """Scan lines along z: winding number > 0 is inside. sg: int16 volume of crossings, prefix-summed by the caller."""
    ox, oy = 1.37e-4 * h, 2.11e-4 * h
    for f in range(len(Fa)):
        a = V[Fa[f, 0]]; b = V[Fa[f, 1]]; c = V[Fa[f, 2]]; ar = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if ar == 0: continue
        i0 = max(0, int(math.floor((min(a[0], b[0], c[0]) - lo[0]) / h))); i1 = min(n[0], int(math.ceil((max(a[0], b[0], c[0]) - lo[0]) / h)) + 1)
        j0 = max(0, int(math.floor((min(a[1], b[1], c[1]) - lo[1]) / h))); j1 = min(n[1], int(math.ceil((max(a[1], b[1], c[1]) - lo[1]) / h)) + 1)
        for i in range(i0, i1):
            X = lo[0] + i * h + ox
            for j in range(j0, j1):
                Y = lo[1] + j * h + oy; w0 = (b[0] - X) * (c[1] - Y) - (b[1] - Y) * (c[0] - X); w1 = (c[0] - X) * (a[1] - Y) - (c[1] - Y) * (a[0] - X); w2 = (a[0] - X) * (b[1] - Y) - (a[1] - Y) * (b[0] - X)
                if ar > 0 and (w0 < 0 or w1 < 0 or w2 < 0): continue
                if ar < 0 and (w0 > 0 or w1 > 0 or w2 > 0): continue
                z = (w0 * a[2] + w1 * b[2] + w2 * c[2]) / ar; k = int(math.ceil((z - lo[2]) / h))
                if k < 0: k = 0
                if k < n[2]: sg[i, j, k] += -1 if ar > 0 else 1   # entering through a back-facing (normal -z) triangle counts +1


class Vol:
    def __init__(s, lo, hi, h, far=None):
        s.h = float(h); s.lo = np.asarray(lo, float); s.n = tuple(int(v) for v in np.ceil((np.asarray(hi, float) - s.lo) / h).astype(int) + 1); s.D = np.full(s.n, far or 60 * h, F)

    @staticmethod
    def load_like(o): v = Vol.__new__(Vol); v.D = o.D.astype(F).copy(); v.lo = np.asarray(o.lo, float); v.h = float(o.h); v.n = v.D.shape; return v

    def sub(s, h, lo, hi):
        """The same field on another grid (trilinear)."""
        o = Vol(lo, hi, h, far=float(s.D.max())); _resamp(s.D, s.lo, s.h, o.D, o.lo, o.h); return o

    def on(s, v):
        """The same field on the grid of v (trilinear)."""
        o = Vol.load_like(v); _resamp(s.D, s.lo, s.h, o.D, o.lo, o.h); return o

    hi = property(lambda s: s.lo + (np.array(s.n) - 1) * s.h)

    def ax(s, k): return s.lo[k] + np.arange(s.n[k]) * s.h

    def _box(s, lo, hi, pad):
        i0 = np.maximum(0, np.floor((np.minimum(lo, hi) - pad - s.lo) / s.h)).astype(np.int64); i1 = np.minimum(s.n, np.ceil((np.maximum(lo, hi) + pad - s.lo) / s.h) + 1).astype(np.int64); return i0, i1

    def ell(s, c, r, k=.02, op=ADD, R=None, amt=0.):
        c = np.asarray(c, float); r = np.broadcast_to(np.asarray(r, float), (3,)).copy(); A = np.eye(3) if R is None else np.asarray(R, float)
        e = np.abs(A) @ r; pad = (k if op != EMB else 0) + 4 * s.h; i0, i1 = s._box(c - e, c + e, pad)
        if (i1 > i0).all(): _ell(s.D, s.lo, s.h, i0, i1, c, r, np.ascontiguousarray(A), float(k), op, float(amt))
        return s

    def stroke(s, P, w, t=None, N=(0, 0, 1), k=.01, op=ADD, amt=0., ng=0, ga=0., nb=0., ba=0., sq=0.):
        """Swept elliptical ribbon. w half width, t half thickness (default round). N thickness direction (one or per point). ng/ga lateral grooves, nb/ba beads per metre. sq>0: flat band with that much edge rounding."""
        P = np.asarray(P, float); m = len(P); auto = t is None and np.ndim(N) == 1; fit = lambda q: np.interp(np.linspace(0, 1, m), np.linspace(0, 1, np.size(q)), np.ravel(np.asarray(q, float))) if np.size(q) > 1 else np.full(m, float(np.ravel(q)[0])); w = fit(w); t = w.copy() if t is None else fit(t); N = np.asarray(N, float); N = N[np.round(np.linspace(0, len(N) - 1, m)).astype(int)].copy() if N.ndim == 2 else np.tile(N, (m, 1))
        if auto and m > 2:                                                                        # round section: carry a normal along the path so that it can never line up with it
            T = np.gradient(P, axis=0); T /= np.maximum(1e-12, np.linalg.norm(T, axis=1, keepdims=True)); u = N[0] if abs(N[0] @ T[0]) < .8 * np.linalg.norm(N[0]) else np.eye(3)[np.argmin(np.abs(T[0]))]
            for i in range(m): u = u - T[i] * (u @ T[i]); u = u / max(1e-9, np.linalg.norm(u)); N[i] = u
        S = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]); pad = (k if op != EMB else 0) + 4 * s.h; r = max(w.max(), t.max()); i0, i1 = s._box(P.min(0) - r, P.max(0) + r, pad)
        if (i1 > i0).all(): _stroke(s.D, s.lo, s.h, i0, i1, P, w, t, N, S, pad, float(k), op, float(amt), float(ng), float(ga), float(nb), float(ba), float(sq))
        return s

    def balls(s, C, r, k=.003, op=ADD, amt=0.):
        C = np.atleast_2d(np.asarray(C, float)); r = np.broadcast_to(np.asarray(r, float), (len(C),)).copy(); _balls(s.D, s.lo, s.h, C, r, (k if op != EMB else 0) + 3 * s.h, float(k), op, float(amt)); return s

    def lathe(s, c, prof, axis=(0, 1, 0), k=.005, op=ADD, amt=0., rd=0., lobes=0, la=0., lp=0., lsharp=1., R=None):
        """Revolve [(r, y), ...] about axis through c. The profile is closed to the axis. lobes/la: flutes, cut la deep between lobes."""
        V = np.asarray(prof, float); V = np.vstack([[[0, V[0, 1]]], V, [[0, V[-1, 1]]]]) if V[0, 0] > 1e-9 or V[-1, 0] > 1e-9 else V
        V = np.vstack([V, [[-1e-4, V[-1, 1]], [-1e-4, V[0, 1]]]]); c = np.asarray(c, float)
        if R is None: y = unit(axis); z = np.array([0, 0, 1.]) if abs(y[2]) < .9 else np.array([1., 0, 0]); z = unit(z - y * (z @ y)); R = np.stack([np.cross(y, z), y, z], 1)
        r = V[:, 0].max() + rd; ends = np.array([c + R @ np.array([sx * r, y, sz * r]) for sx in (-1, 1) for sz in (-1, 1) for y in (V[:, 1].min() - rd, V[:, 1].max() + rd)]); i0, i1 = s._box(ends.min(0), ends.max(0), (k if op != EMB else 0) + 4 * s.h)
        if (i1 > i0).all(): _prof(s.D, s.lo, s.h, i0, i1, c, np.ascontiguousarray(R), V, 0, 0., float(rd), float(lobes), float(la), float(lp), float(lsharp), float(k), op, float(amt))
        return s

    def extrude(s, c, poly, hz, R=None, rd=.005, k=.005, op=ADD, amt=0.):
        V = np.asarray(poly, float); c = np.asarray(c, float); R = np.eye(3) if R is None else np.asarray(R, float); lo, hi = V.min(0), V.max(0)
        ends = np.array([c + R @ np.array([x, y, z]) for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (-hz, hz)]); i0, i1 = s._box(ends.min(0), ends.max(0), (k if op != EMB else 0) + 4 * s.h)
        if (i1 > i0).all(): _prof(s.D, s.lo, s.h, i0, i1, c, np.ascontiguousarray(R), V, 1, float(hz), float(rd), 0., 0., 0., 1., float(k), op, float(amt))
        return s

    def box(s, c, hs, R=None, rd=.01, k=.005, op=ADD, amt=0.):
        x, y, z = hs; return s.extrude(c, [(-x, -y), (x, -y), (x, y), (-x, y)], z, R, min(rd, .9 * min(hs)), k, op, amt)

    def field(s, fn, lo=None, hi=None, k=.01, op=ADD, amt=0., pad=0.):
        """fn(X, Y, Z) -> distance, on float32 blocks."""
        i0, i1 = s._box(s.lo if lo is None else np.asarray(lo, float), s.hi if hi is None else np.asarray(hi, float), pad); 
        if not (i1 > i0).all(): return s
        X = (s.lo[0] + np.arange(i0[0], i1[0]) * s.h).astype(F)[:, None, None]; Y = (s.lo[1] + np.arange(i0[1], i1[1]) * s.h).astype(F)[None, :, None]; Z = (s.lo[2] + np.arange(i0[2], i1[2]) * s.h).astype(F)[None, None, :]
        sl = tuple(slice(a, b) for a, b in zip(i0, i1)); E = np.asarray(fn(X, Y, Z), F); E = np.ascontiguousarray(np.broadcast_to(E, tuple(i1 - i0))); T = np.ascontiguousarray(s.D[sl]); _merge(T, E, float(k), op, float(amt)); s.D[sl] = T; return s

    def push(s, fn, lo=None, hi=None, band=None):
        """Raise the surface by fn(X, Y, Z) metres along its normal."""
        i0, i1 = s._box(s.lo if lo is None else np.asarray(lo, float), s.hi if hi is None else np.asarray(hi, float), 0)
        X = (s.lo[0] + np.arange(i0[0], i1[0]) * s.h).astype(F)[:, None, None]; Y = (s.lo[1] + np.arange(i0[1], i1[1]) * s.h).astype(F)[None, :, None]; Z = (s.lo[2] + np.arange(i0[2], i1[2]) * s.h).astype(F)[None, None, :]
        s.D[tuple(slice(a, b) for a, b in zip(i0, i1))] -= np.asarray(fn(X, Y, Z), F); return s

    def merge(s, o, k=.01, op=ADD, amt=0.): _merge(s.D, o.D, float(k), op, float(amt)); return s

    def mirror(s):
        """Copy the +x half onto -x (the grid must be symmetric about x = 0)."""
        s.D = np.minimum(s.D, s.D[::-1]) if False else np.concatenate([s.D[:s.n[0] // 2:-1], s.D[s.n[0] // 2:]], 0) if s.n[0] % 2 else np.concatenate([s.D[:s.n[0] // 2 - 1:-1], s.D[s.n[0] // 2:]], 0); return s

    def weather(s, amp=.0015, freq=9, octv=5, seed=1, chip=0., chipf=3., chipt=.28, band=None):
        _weather(s.D, s.lo, s.h, float(amp), float(freq), octv, seed, float(chip), float(chipf), float(chipt), float(band or 6 * s.h)); return s

    def blur(s, sig, mask=None):
        """Gaussian on the field, sigma in metres: melts sharp detail like centuries of rain."""
        from scipy.ndimage import gaussian_filter
        B = gaussian_filter(s.D, sig / s.h, truncate=2.5); s.D = B if mask is None else (s.D * (1 - mask) + B * mask).astype(F); return s

    def crisp(s, sig, amount):
        """Unsharp mask on the field: deepens carved lines."""
        from scipy.ndimage import gaussian_filter
        s.D += amount * (s.D - gaussian_filter(s.D, sig / s.h, truncate=2.5)); return s

    def at(s, P): return _gather(s.D, s.lo, s.h, np.atleast_2d(np.asarray(P, float)))

    def snap(s, P, d=(0, 0, -1), reach=.5, out=0.):
        """Move points along d until they meet the surface (first hit), then back out by `out`."""
        P = np.atleast_2d(np.asarray(P, float)).copy(); d = np.broadcast_to(np.asarray(d, float), P.shape); t = np.zeros(len(P)); done = np.zeros(len(P), bool)
        for _ in range(int(reach / (.4 * s.h))):
            v = s.at(P + d * t[:, None]); done |= v < 0; t = np.where(done, t, t + np.clip(v * .7, .25 * s.h, 4 * s.h))
            if done.all(): break
        return P + d * (t - out)[:, None]

    def normal(s, P, e=1.5):
        P = np.atleast_2d(np.asarray(P, float)); e *= s.h; I = np.eye(3) * e; n = np.stack([s.at(P + I[a]) - s.at(P - I[a]) for a in range(3)], 1); return n / np.maximum(1e-9, np.linalg.norm(n, axis=1, keepdims=True))

    def cling(s, P, it=6):
        """Project points onto the surface along the gradient."""
        P = np.atleast_2d(np.asarray(P, float)).copy()
        for _ in range(it): P -= s.normal(P) * np.clip(s.at(P), -.1, .1)[:, None] * .9
        return P

    def drape(s, P, w, t, k=.004, out=None, **kw):
        """A band that lies on the surface: points cling, thickness follows the local normal."""
        P = resample(P, max(w if np.isscalar(w) else np.max(w), 3 * s.h) * .8); m = len(P); w = np.interp(np.linspace(0, 1, m), np.linspace(0, 1, np.size(w)), np.atleast_1d(w)); Q = s.cling(P); N = s.normal(Q, 3); return s.stroke(Q + N * (t * .3 if out is None else out), w, t, N, k=k, **kw)

    def squash(s, f, z0=0., lo=None, hi=None):
        """Press the form towards the plane z0 by the factor f (<1): a full round becomes relief. Distances are renormalised."""
        o = Vol.__new__(Vol); o.h = s.h; n = int(math.ceil((s.n[2] - 1) * f)) + 1; o.lo = s.lo.copy(); o.lo[2] = z0 + (s.lo[2] - z0) * f; z = np.minimum(np.arange(n) / f, s.n[2] - 1.0001); k = z.astype(int); t = (z - k).astype(F); o.D = s.D[:, :, k] * (1 - t) + s.D[:, :, np.minimum(k + 1, s.n[2] - 1)] * t; o.n = o.D.shape
        g = np.zeros(o.n, F)
        for a in range(3): e = np.gradient(o.D, s.h, axis=a).astype(F); g += e * e
        o.D /= np.clip(np.sqrt(g), .6, 1.05 / f); return o

    def add(s, o, k=.01, op=ADD, amt=0.):
        """Blend a volume of the same voxel size whose origin lies anywhere (resampled, axis aligned)."""
        return s.put(o, np.column_stack([np.eye(3), np.zeros(3)]), 1., k, op, amt)

    def save(s, p, **kw): np.savez(p, D=s.D.astype(np.float16) if s.h > 0 else s.D, lo=s.lo, h=s.h, **kw)

    @staticmethod
    def load(p):
        z = np.load(p); v = Vol.__new__(Vol); v.D = z['D'].astype(F); v.lo = z['lo']; v.h = float(z['h']); v.n = v.D.shape; return v

    def crop(s, pad=3):
        m = s.D < s.h * 1.5; b = [np.where(m.any(tuple(a for a in range(3) if a != k)))[0] for k in range(3)]; sl = tuple(slice(max(0, x[0] - pad), x[-1] + pad + 1) for x in b); s.lo = s.lo + np.array([x.start for x in sl]) * s.h; s.D = np.ascontiguousarray(s.D[sl]); s.n = s.D.shape; return s

    def put(s, o, M, scale=1., k=.02, op=ADD, amt=0.):
        """Blend another volume in, placed by the 3x4 matrix M (rotation|translation) and a uniform scale."""
        M = np.asarray(M, float); c = np.array([[x, y, z] for x in (o.lo[0], o.hi[0]) for y in (o.lo[1], o.hi[1]) for z in (o.lo[2], o.hi[2])]) * scale @ M[:, :3].T + M[:, 3]; i0, i1 = s._box(c.min(0), c.max(0), 0); T = np.ascontiguousarray(s.D[i0[0]:i1[0], i0[1]:i1[1], i0[2]:i1[2]]); _put(T, s.lo + i0 * s.h, s.h, o.D, o.lo, o.h, np.linalg.inv(M[:, :3]), M[:, 3].copy(), float(scale), float(k), op, float(amt)); s.D[i0[0]:i1[0], i0[1]:i1[1], i0[2]:i1[2]] = T; return s

    @staticmethod
    def from_mesh(V, Fa, h, pad=.05, band=None, lo=None, hi=None):
        V = np.asarray(V, float); Fa = np.asarray(Fa, np.int64); band = band or 10 * h; v = Vol(V.min(0) - pad if lo is None else lo, V.max(0) + pad if hi is None else hi, h, far=band)
        X = V[Fa][:, :, 0]; a = np.clip(np.floor((X.min(1) - band - v.lo[0]) / h), 0, v.n[0]).astype(int); b = np.clip(np.ceil((X.max(1) + band - v.lo[0]) / h) + 1, 0, v.n[0]).astype(int); cnt = np.maximum(b - a, 0); ids = np.repeat(np.arange(len(Fa)), cnt); off = np.arange(cnt.sum()) - np.repeat(np.cumsum(cnt) - cnt, cnt); sl = np.repeat(a, cnt) + off
        o = np.argsort(sl, kind='stable'); start = np.searchsorted(sl[o], np.arange(v.n[0] + 1)); _splat(v.D, v.lo, v.h, V, Fa, band, ids[o], start)
        sg = np.zeros(v.n, np.int16); _wind(np.array(v.n), v.lo, h, V, Fa, sg); np.cumsum(sg, 2, out=sg); v.D[sg > 0] *= -1; v.winding = (int(sg[:, :, -1].min()), int(sg[:, :, -1].max())); return v


@njit(parallel=True, fastmath=True, cache=True)
def _put(T, tlo, th, O, olo, oh, Ai, b, sc, k, op, amt):
    n = T.shape; m = O.shape
    for i in prange(n[0]):
        x = tlo[0] + i * th - b[0]
        for j in range(n[1]):
            y = tlo[1] + j * th - b[1]
            for l in range(n[2]):
                z = tlo[2] + l * th - b[2]; u = (Ai[0, 0] * x + Ai[0, 1] * y + Ai[0, 2] * z) / sc; v = (Ai[1, 0] * x + Ai[1, 1] * y + Ai[1, 2] * z) / sc; w = (Ai[2, 0] * x + Ai[2, 1] * y + Ai[2, 2] * z) / sc
                u = (u - olo[0]) / oh; v = (v - olo[1]) / oh; w = (w - olo[2]) / oh
                if u < 0 or v < 0 or w < 0 or u > m[0] - 1 or v > m[1] - 1 or w > m[2] - 1: continue
                T[i, j, l] = _blend(T[i, j, l], _samp(O, m, u, v, w) * sc, k, op, amt)


@njit(parallel=True, fastmath=True, cache=True)
def _resamp(D, lo, h, E, elo, eh):
    n = D.shape; m = E.shape
    for i in prange(m[0]):
        for j in range(m[1]):
            for k in range(m[2]): E[i, j, k] = _samp(D, n, (elo[0] + i * eh - lo[0]) / h, (elo[1] + j * eh - lo[1]) / h, (elo[2] + k * eh - lo[2]) / h)
@njit(parallel=True, fastmath=True, cache=True)
def _nz(D, lo, h, f, s, band):
    n = D.shape; R = np.zeros(n, np.float32)
    for i in prange(n[0]):
        for j in range(n[1]):
            for k in range(n[2]):
                if abs(D[i, j, k]) < band: R[i, j, k] = vn((lo[0] + i * h) * f, (lo[1] + j * h) * f, (lo[2] + k * h) * f, s)
    return R
def nz(v, f, s, band=.08):
    """Value noise (-1..1) on the grid of v, near its surface."""
    return _nz(v.D, v.lo, v.h, float(f), s, float(band))


def resample(P, step):
    P = np.asarray(P, float); L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]); n = max(2, int(math.ceil(L[-1] / step)) + 1); t = np.linspace(0, L[-1], n); return np.stack([np.interp(t, L, P[:, a]) for a in range(P.shape[1])], 1)


def spline(P, n=24):
    """Catmull-Rom through the points (any width: extra columns such as radii are interpolated too)."""
    P = np.asarray(P, float); Q = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]]); out = []; m = len(P) - 1; per = max(2, int(math.ceil(n / m)))
    for i in range(m):
        a, b, c, d = Q[i:i + 4]; t = np.linspace(0, 1, per, endpoint=False)[:, None]; out.append(.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3))
    return np.vstack(out + [P[-1:]])


def spiral(c, r0, r1, turns, a0, u, v, n=40, lift=0., pw=1.):
    """Volute from radius r0 to r1 in the plane u, v."""
    t = np.linspace(0, 1, n); a = a0 + turns * 2 * math.pi * t; r = r0 + (r1 - r0) * t ** pw; w = np.cross(u, v); return np.asarray(c) + (np.cos(a) * r)[:, None] * np.asarray(u, float) + (np.sin(a) * r)[:, None] * np.asarray(v, float) + (t * lift)[:, None] * w


def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def render(v, az=30, el=12, size=(640, 800), out=None, light=(-.55, .62, .56), zoom=1., center=None, fov=0., gamma=True):
    """az 0 looks at the front (+Z side). Light is given in camera space (x right, y up, z to the eye)."""
    a, e = math.radians(az), math.radians(el); f = np.array([math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e)]); dr = -f; rt = np.array([math.cos(a), 0, -math.sin(a)]); up = np.cross(rt, dr); up = up if up[1] > 0 else -up
    lo, hi = v.lo, v.hi; c = (lo + hi) / 2 if center is None else np.asarray(center, float); ext = (hi - lo) / 2; W, H = size; hw = np.abs(rt) @ ext; hh = np.abs(up) @ ext; px = max(2 * hw / W, 2 * hh / H) * 1.04 / zoom
    ld = unit(light); L = rt * ld[0] + up * ld[1] + f * ld[2]; diag = float(np.linalg.norm(ext) * 2 + 1); eye = c + f * diag * 1.6
    im = _march(v.D, v.lo, v.h, c, dr, up, rt, px, W, H, diag, 1. if fov else 0., eye, unit(L)); im = np.clip(im, 0, None); im = im * (1 + im / 4) / (1 + im); im = np.clip(im, 0, 1) ** (1 / 2.2) * 1.12
    im = (np.clip(im, 0, 1) * 255).astype(np.uint8)
    if out: from PIL import Image; Image.fromarray(im).save(out)
    return im


def sheet(v, out, views=((0, 5), (40, 12), (90, 5), (180, 5)), size=(480, 600), **kw):
    from PIL import Image
    Image.fromarray(np.concatenate([render(v, a, e, size, **kw) for a, e in views], 1)).save(out)
