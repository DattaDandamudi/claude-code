"""hut_a (square, hipped thatch, veranda), hut_b (barrel-vaulted apsidal hut, the form copied in stone at Lomas Rishi), lean_to, fence_3, gate_bamboo."""
from parts import *
from kitout import Piece


def rrect(u, hx, hz, r):
    """Point on a rounded rectangle, u 0..1 by arc length, starting at the middle of the +Z side going to +X. Returns x,z,nx,nz."""
    u = np.mod(np.asarray(u, float), 1.0)
    sx, sz = hx - r, hz - r; q = np.pi / 2 * r
    segs = [sx, q, 2 * sz, q, 2 * sx, q, 2 * sz, q, sx]; tot = sum(segs); d = u * tot
    X, Z, NX, NZ = [np.zeros_like(d) for _ in range(4)]
    e = 0.0
    def put(m, x, z, nx, nz):
        X[m], Z[m], NX[m], NZ[m] = x, z, nx, nz
    for i, L in enumerate(segs):
        m = (d >= e - 1e-9) & (d <= e + L + 1e-9); t = d[m] - e
        if i == 0: put(m, t, hz, 0, 1)
        elif i == 1: a = t / r; put(m, sx + r * np.sin(a), sz + r * np.cos(a), np.sin(a), np.cos(a))
        elif i == 2: put(m, hx, sz - t, 1, 0)
        elif i == 3: a = t / r; put(m, sx + r * np.cos(a), -sz - r * np.sin(a), np.cos(a), -np.sin(a))
        elif i == 4: put(m, sx - t, -hz, 0, -1)
        elif i == 5: a = t / r; put(m, -sx - r * np.sin(a), -sz - r * np.cos(a), -np.sin(a), -np.cos(a))
        elif i == 6: put(m, -hx, -sz + t, -1, 0)
        elif i == 7: a = t / r; put(m, -sx - r * np.cos(a), sz + r * np.sin(a), -np.cos(a), np.sin(a))
        else: put(m, -sx + t, hz, 0, 1)
        e += L
    return X, Z, NX, NZ, tot


def plank_door(w, h, l, seed=0):
    """Three adzed boards on battens, iron ring. Hinge edge at x=0, leaf toward +X, face +Z."""
    out = []; g = rng(seed); bw = w / 3
    for i in range(3):
        out.append(xf(boxz((bw * 0.965, h - g.uniform(0, 0.03), 0.035), mat=WOOD, bev=0.006, rings=[7, 3, 2][l], noise=[0.004, 0.002, 0][l], seed=seed + i), t=(bw * (i + 0.5), h / 2, g.normal(0, 0.003))))
    for y in (0.28, h * 0.52, h - 0.28):
        out.append(xf(boxz((w * 0.94, 0.10, 0.03), mat=WOOD, bev=0.006, rings=[5, 2, 2][l], noise=0.002, seed=seed + 9), t=(w / 2, y, 0.03)))
        if l == 0:
            for x in (bw * 0.5, bw * 1.5, bw * 2.5):
                out.append(blob((x, y, 0.047), 0.012, 'M_iron', sub=1, amp=0.05, squash=(1, 1, 0.6)))
    if l < 2:
        th = np.linspace(0, TAU, 17); out.append(tube(np.stack([w * 0.86 + np.sin(th) * 0.045, h * 0.45 - 0.045 + np.cos(th) * 0.045, 0.055 + 0.01 * np.cos(th)], 1), 0.006, [6, 4][l], 'M_iron', cap=(False, False)))
        out.append(blob((w * 0.86, h * 0.45, 0.05), 0.022, 'M_iron', sub=1, amp=0.05, squash=(1, 1, 0.5)))
    return out


def door_frame(w, h, l, seed=0, d=0.12, j=0.11):
    """Jambs, threshold and a lintel that runs past them, with a carved bead. Opening w x h, foot at y=0, centred, facing +Z."""
    out = []; r = [6, 3, 2][l]; nz = [0.004, 0.002, 0][l]
    for s in (-1, 1):
        out.append(xf(boxz((j, h, d), mat=WOOD, bev=0.012, rings=r + 2, noise=nz, seed=seed + s), t=(s * (w / 2 + j / 2), h / 2, 0)))
        if l == 0:
            out.append(xf(boxz((0.022, h - 0.1, 0.02), mat=WOOD, bev=0.008, rings=4, seed=seed + s), t=(s * (w / 2 + j * 0.42), h / 2, d / 2 + 0.006)))
    out.append(xf(boxz((w + 2 * j + 0.42, 0.15, d + 0.05), mat=WOOD, bev=0.016, rings=r, noise=nz * 1.3, seed=seed + 5), t=(0, h + 0.075, 0.012)))
    out.append(xf(boxz((w + 2 * j + 0.1, 0.09, d + 0.10), mat=WOOD, bev=0.02, rings=r, noise=nz, seed=seed + 6), t=(0, 0.02, 0.02)))
    if l == 0:                 # lotus buds along the lintel
        for i in range(7):
            x = (i - 3) * (w + 0.2) / 7; q = np.array([[0.004, 0], [0.024, 0.006], [0.030, 0.018], [0.018, 0.032], [0.002, 0.038]])
            out.append(xf(lathe(q, 8, WOOD), rotm([1, 0, 0], np.pi / 2), (x, h + 0.075, d / 2 + 0.035)))
    return out


def wall_uv(per_u):
    """u: metres along the wall, v height; across the thickness in reveals and tops."""
    def f(q):
        P, N = q.P, q.N
        a = np.arctan2(P[:, 0], P[:, 2])
        horiz = np.abs(N[:, 1]) > 0.7
        ax = np.abs(N[:, 0]) > np.abs(N[:, 2])
        u = np.where(ax, P[:, 2], P[:, 0])
        return np.where(horiz[:, None], P[:, [0, 2]], np.stack([u, P[:, 1]], 1))
    return f


def hut_a():
    p = Piece('hut_a'); ox, oz = 0.0, -0.35
    HW, HD, T_, Y0, YT = 2.1, 1.85, 0.17, 0.30, 2.66           # wall half sizes, half thickness, plinth, wall top
    dw, dh = 0.98, 1.86
    R0 = dict(hx=2.92, hz=2.92, r=0.85)
    top = 5.02; ey = 2.44

    def surf(u, v):
        x, z, _, _, _ = rrect(u, **R0); u, v = np.broadcast_arrays(u, v)
        rx = np.clip(x * 0.42, -0.95, 0.95); rz = z * 0.02 - 0.1
        w = np.maximum(v, 0) ** 1.04; X = rx + (x - rx) * w; Z = rz + (z - rz) * w
        y = top - (top - ey) * (0.80 * v + 0.20 * v ** 2.0) - 0.20 * np.sin(np.pi * np.clip(v, 0, 1)) * (0.7 + 0.6 * vnoise(np.stack([X * 0.55, Z * 0.55], -1)))
        y = y - 0.13 * v ** 3 * (1 + vnoise(np.stack([x * 0.7 + 4, z * 0.7], -1))) - np.maximum(v - 1, 0) * 1.2
        # one corner has slumped
        y = y - 0.26 * v ** 2 * np.exp(-(((x - 2.6) / 1.2) ** 2 + ((z + 2.4) / 1.3) ** 2))
        return np.stack([X, y, Z], -1)

    g = rng(41)
    holes = [(-1.45, 1.5, 0.36, 0.34, 0), (2.27, 1.1, -0.9, 0.42, 1), (-2.27, 1.75, 0.5, 0.36, 2)]      # places where plaster has fallen away

    def f(q):
        X = q - [ox, 0, oz]
        nz = 0.016 * vnoise(q * 1.7) + 0.007 * vnoise(q * 5.1 + 4) + 0.003 * vnoise(q * 13)
        bow = 0.05 * np.exp(-np.maximum(X[:, 1] - Y0, 0) / 0.28)
        out = sd_box(X, (0, (YT + Y0) / 2 - 0.2, 0), (HW + T_, (YT - Y0) / 2 + 0.2, HD + T_), 0.30) - bow
        inn = sd_box(X, (0, 2.0, 0), (HW - T_, 1.71, HD - T_), 0.24)
        d = smax(out, -inn, 0.05)
        lump = 0.05 * vnoise(np.stack([X[:, 0] * 1.4, X[:, 2] * 1.4], -1))
        d = smax(d, X[:, 1] - (YT + lump), 0.10)
        d = smax(d, -sd_box(X, (0, Y0 + dh / 2 - 0.1, HD), (dw / 2 + 0.08, dh / 2 + 0.18, 0.6), 0.05), 0.09)
        d = smax(d, -sd_box(X, (1.32, 1.52, HD), (0.24, 0.24, 0.6), 0.08), 0.10)            # window
        d = smax(d, -sd_box(X, (-1.36, 1.5, HD + T_), (0.17, 0.21, 0.13), 0.10), 0.05)     # lamp niche
        for hx, hy, hz, hr, k in holes[1:]:
            r = np.linalg.norm((q - [hx + ox, hy, hz + oz]) * [0.5, 1, 0.85], axis=1) + 0.16 * vnoise(q * 3.3 + k * 9) + 0.06 * vnoise(q * 9 + k)
            d = np.where(np.abs(X[:, 0]) > HW - 0.03, smax(d, -(np.maximum(r - hr, (HW + 0.055) - np.abs(X[:, 0]))), 0.012), d)
        # plinth with veranda and two worn steps
        pl = sd_box(q, (0, 0.0, 0.10), (2.72, 0.30, 2.55), 0.13) - 0.03 * np.exp(-np.maximum(q[:, 1], 0) / 0.1)
        pl = sdf.smin(pl, sd_box(q, (0, -0.09, 2.80), (0.80, 0.24, 0.36), 0.08), 0.05)
        wear = 0.035 * np.exp(-((q[:, 0] / 0.42) ** 2)) * smoothstep(1.6, 2.4, q[:, 2]) * (q[:, 1] > 0.1)
        d = sdf.smin(d, pl + wear, 0.09)
        return d + nz

    for l in (0, 1, 2):
        A = []
        A.append(solid('hut_a', f, (-3.0, -0.35, -2.7), (3.0, 2.85, 3.35), 0.034, [11000, 3400, 700][l], MUD))
        # wattle behind the fallen plaster
        if l < 2:
            for hx, hy, hz, hr, k in holes[1:]:
                sx = np.sign(hx) * (HW + 0.07)
                for i in range([7, 3][l]):
                    z = hz + oz + (i - [3, 1][l]) * [0.13, 0.3][l] + g.normal(0, 0.012); A.append(tube(resample([[sx, hy - 0.6, z], [sx + 0.01, hy, z + 0.02], [sx, hy + 0.6, z]], n=[6, 3][l]), 0.017, [6, 4][l], WOOD))
                for i in range([17, 5][l]):
                    y = hy + (i - [8, 2][l]) * [0.052, 0.2][l] + g.normal(0, 0.008); zz = np.linspace(-0.62, 0.62, [22, 4][l]); w = np.cos(np.pi * (zz + 0.0) / 0.13 + np.pi * i) * 0.020
                    A.append(tube(np.stack([sx + w, np.full(len(zz), y) + wander(len(zz), 0.005, 4, g), zz + hz + oz], 1), 0.0095, [5, 3][l], WOOD, cap=(False, False)))
        # door, ajar
        A += xf(door_frame(dw, dh, l, 3, d=0.15), t=(ox, Y0 + 0.02, oz + HD + T_ - 0.06))
        A += xf(plank_door(dw * 0.98, dh - 0.03, l, 7), rotm([0, 1, 0], np.radians(28)), (ox - dw / 2 + 0.02, Y0 + 0.05, oz + HD + T_ - 0.15))
        A.append(xf(sheet(np.array([[[-0.9, 0, 0], [0.9, 0, 0]], [[-0.9, 2.0, 0], [0.9, 2.0, 0]]], float), mat=MUD), t=(ox, Y0, oz - 0.6)))
        # window: bamboo lattice and a wooden sill
        wx, wy, wz = ox + 1.32, 1.52, oz + HD + 0.03
        for i in range([5, 5, 0][l]):
            A.append(bamboo((wx - 0.18 + i * 0.09, wy - 0.31, wz), (wx - 0.18 + i * 0.09, wy + 0.31, wz), 0.011, max(l, 1), i, node=0.25))
        for i in range([3, 0, 0][l]):
            A.append(bamboo((wx - 0.31, wy - 0.14 + i * 0.14, wz + 0.02), (wx + 0.31, wy - 0.14 + i * 0.14, wz + 0.02), 0.010, 1, i + 9, node=0.25))
        if l < 2:
            A.append(xf(boxz((0.72, 0.05, 0.30), mat=WOOD, bev=0.01, rings=4, noise=0.003, seed=4), t=(wx, wy - 0.27, oz + HD + T_ - 0.03)))
            A.append(xf(boxz((0.74, 0.07, 0.26), mat=WOOD, bev=0.01, rings=4, noise=0.003, seed=5), t=(wx, wy + 0.28, oz + HD + T_ - 0.05)))
        # veranda posts with forked heads, eave beam, wall plate
        pz = 2.36
        for i, x in enumerate((-2.32, -0.92, 0.94, 2.30)):
            A += log((x, 0.20, pz), (x + g.normal(0, 0.03), 2.34, pz + g.normal(0, 0.02)), 0.062 + 0.008 * (i % 2), l, 60 + i, fork=0.15 if l < 2 else 0, bend=0.05)
            if l < 2:
                A += lashing((x, 2.43, pz), (0, 1, 0), 0.075, l, 4, 0.0075, i, cross=(1, 0, 0))
                A.append(blob((x, 0.30, pz), 0.12, 'M_granite_dark', sub=[2, 1][l], amp=0.22, squash=(1.15, 0.45, 1.1), seed=i, flat=0.3))
        A += log((-2.62, 2.47, pz), (2.62, 2.45, pz), 0.052, l, 71, bend=0.02)
        for s in (-1, 1):
            A += log((s * 2.45, 2.49, 2.6), (s * 2.42, 2.49, -2.6), 0.05, l, 73 + s, bend=0.012)
        us = np.linspace(0, 1, 27)[:-1] + 0.013
        A += rafters(surf, us, l, 0.027, v=(0.05, 0.975), off=0.115, n=5)
        A += withies(surf, (0.86, 0.72, 0.58), l, 0.010, off=0.085, n=64)
        A += thatch(surf, 132, l, seed=5, courses=6, closed=True, thick=0.055, eave=0.30, dens=1.0, eave_dens=1.1)
        A += ridge_cap(surf(np.array([0.80, 0.86, 0.0, 0.14, 0.20]), np.zeros(5))[[0, 2, 4]] * [1, 1, 0] + [[-0.12, 0.0, -0.1], [0, 0.0, -0.1], [0.12, 0.0, -0.1]], l, 8, r=0.19)
        if l == 0:                     # stones on ropes keep the straw down in the dust storms
            for i, u in enumerate((0.07, 0.19, 0.42, 0.57, 0.83, 0.93)):
                v = np.linspace(0.02, 1.0, 14); P = surf(np.full(14, u), v) + [0, 0.115, 0]; e = P[-1] + np.array([0, -0.38 - 0.1 * (i % 3), 0]); nx = norm(P[-1] * [1, 0, 1]) * 0.05
                A.append(rope(np.vstack([P, P[-1] + nx + [0, -0.06, 0], e + nx]), 0.0085, 0)); s_ = blob(e + nx + [0, -0.07, 0], 0.078, 'M_granite_dark', sub=2, amp=0.30, seed=i, flat=0.42, squash=(1, 1.12, 0.86)); A.append(s_)
                A += lashing(e + nx + [0, -0.06, 0], (1, 0.2, 0), 0.062, 0, 2, 0.006, i)
        # a ledge of household things on the veranda
        if l < 2:
            A.append(xf(pot([(0.02, 0), (0.09, 0.005), (0.155, 0.08), (0.165, 0.15), (0.12, 0.23), (0.062, 0.26), (0.06, 0.285), (0.085, 0.305)], l + (l == 0) * 0, 3), t=(-1.72, 0.30, 2.0)))
            A.append(xf(pot([(0.02, 0), (0.07, 0.004), (0.11, 0.06), (0.112, 0.11), (0.08, 0.16), (0.045, 0.18), (0.06, 0.20)], l, 4), t=(-1.40, 0.30, 1.86)))
            A += diya((-1.36 + ox, 1.36, oz + HD + T_ - 0.03), l)
        p.lod[l] = A
    c = []
    c.append(xf(boxz((5.44, 0.30, 5.1), mat='COL', bev=0.001), t=(0, 0.15, 0.10)))
    c.append(ramp(1.7, 0.30, 0.62, (0, 0, 2.62)))
    for (x, z, w, d) in ((0, oz - HD, 4.5, 0.36), (-HW, oz, 0.36, 4.0), (HW, oz, 0.36, 4.0), (0, oz + HD, 4.5, 0.36)):
        c.append(xf(boxz((w, 2.3, d), mat='COL', bev=0.001), t=(x, 1.42, z)))
    for x in (-2.32, -0.92, 0.94, 2.30):
        c.append(xf(boxz((0.14, 2.2, 0.14), mat='COL', bev=0.001), t=(x, 1.3, 2.36)))
    c.append(roofcol(surf, 12, 3))
    p.col = c; p.ao = dict(dist=3.4, samples=64)
    p.empty('lamp.01', (-1.36, 1.44, oz + HD + T_ + 0.0)); p.empty('lamp.02', (0, 1.5, -0.3)); p.empty('fx.01', (0, 5.0, -0.1)); p.empty('socket.01', (0, 2.38, 2.42))
    return p


def diya(c, l):
    q = np.array([[0.006, 0], [0.022, 0.001], [0.040, 0.012], [0.045, 0.024], [0.041, 0.024], [0.032, 0.012], [0.004, 0.008]])
    a = lathe(q, [16, 9, 5][l], CLAY); a.P[:, 2] += np.maximum(a.P[:, 2] - 0.02, 0) * 0.7
    return [xf(a, t=c)]


def ramp(w, h, d, t):
    P = np.array([[-w / 2, 0, d], [w / 2, 0, d], [-w / 2, h, 0], [w / 2, h, 0], [-w / 2, 0, 0], [w / 2, 0, 0]], float)
    return xf(Part(P, P[:, :2], [[0, 1, 3], [0, 3, 2], [0, 2, 4], [1, 5, 3]], 'COL'), t=t)


def roofcol(surf, nu, nv, closed=True):
    U, V = np.meshgrid(np.linspace(0, 1, nu + 1), np.linspace(0.02, 1, nv)); P = surf(U, V) + np.array([0, 0.06, 0])
    s = sheet(P, mat='COL'); f = np.cross(s.P[s.T[:, 1]] - s.P[s.T[:, 0]], s.P[s.T[:, 2]] - s.P[s.T[:, 0]])
    if f[:, 1].sum() < 0:
        s.T = s.T[:, ::-1]
    return s


def hut_b():
    p = Piece('hut_b'); g = rng(52)
    W, top, ey, zf, zb = 2.05, 3.72, 0.92, 2.55, -1.15           # half width at the eave, crown, eave height, front plane, apse centre

    def surf(u, v):
        """U-shaped eave: down the +X side from the front, round the apse, back along -X. Convex barrel with a slight keel."""
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        side = zf - zb; arc = np.pi * W; tot = 2 * side + arc; d = u * tot
        a = np.clip((d - side) / arc, 0, 1) * np.pi
        ex = np.cos(a) * W; ez = np.where(d < side, zf - d, np.where(d > side + arc, zb + (d - side - arc), zb - np.sin(a) * W))
        rx = 0 * ex; rz = np.where(d < side, zf - d, np.where(d > side + arc, zb + (d - side - arc), zb))
        s = np.sin(np.clip(v, 0, 1.2) * np.pi / 2) ** 0.92; h = np.cos(np.clip(v, 0, 1) * np.pi / 2) ** 0.80
        X = rx + (ex - rx) * s; Z = rz + (ez - rz) * s * (0.96)
        sag = 0.14 * np.sin(np.pi * np.clip((zf - Z) / (zf - zb), 0, 1)) * (1 - v)
        y = ey + (top - ey) * h + 0.22 * np.exp(-(v / 0.10) ** 2) - sag + 0.05 * vnoise(np.stack([X * 0.8, Z * 0.8], -1)) - np.maximum(v - 1, 0) * 1.5
        y = y + 0.20 * smoothstep(zf - 1.2, zf, Z) * (1 - 0.6 * v)
        return np.stack([X * (1 + 0.03 * np.sin(Z * 1.7) * v), y, Z], -1)

    def arch(x, z):
        """roof height above x at the front"""
        s = np.clip(np.abs(x) / W, 0, 1); v = np.arcsin(s ** (1 / 0.92)) * 2 / np.pi
        return ey + (top - ey) * np.cos(v * np.pi / 2) ** 0.8

    dw, dh, zw = 0.92, 1.72, 2.02

    def f(q):
        nz = 0.015 * vnoise(q * 1.8 + 7) + 0.007 * vnoise(q * 5.3) + 0.003 * vnoise(q * 12)
        rad = np.where(q[:, 2] > zb, np.abs(q[:, 0]), np.hypot(q[:, 0], q[:, 2] - zb)) - 1.72 - 0.05 * np.exp(-np.maximum(q[:, 1] - 0.3, 0) / 0.2)
        o = smax(smax(rad, q[:, 2] - zw - 0.03 * np.exp(-np.maximum(q[:, 1] - 0.3, 0) / 0.2), 0.22), -q[:, 1] - 0.3, 0.02)
        # side walls are low and stop under the eave; the gable wall climbs to the vault
        h = np.where(q[:, 2] > zw - 0.30, arch(q[:, 0], q[:, 2]) - 0.20, 1.55)
        o = smax(o, q[:, 1] - h, 0.08)
        r2 = np.where(q[:, 2] > zb, np.abs(q[:, 0]), np.hypot(q[:, 0], q[:, 2] - zb)) - 1.46
        i = np.maximum(np.maximum(r2, q[:, 2] - (zw - 0.27)), 0.34 - q[:, 1]); d = smax(o, -i, 0.05)
        d = smax(d, -sd_box(q, (0, 0.32 + dh / 2 - 0.1, zw), (dw / 2 + 0.08, dh / 2 + 0.16, 0.5), 0.05), 0.08)
        d = smax(d, -(np.hypot(q[:, 0], q[:, 1] - 2.62) - 0.20 + (np.abs(q[:, 2] - zw) > 0.6) * 9), 0.07)
        for (hx, hy, r0) in ((-1.22, 1.02, 0.26),):
            r = np.linalg.norm((q - [hx, hy, zw]) * [1, 1, 0.6], axis=1) + 0.13 * vnoise(q * 3.7 + 2) + 0.05 * vnoise(q * 9)
            d = np.where(q[:, 2] > zw - 0.13, smax(d, -np.maximum(r - r0, zw - 0.075 - q[:, 2]), 0.012), d)
        pl = np.where(q[:, 2] > zb, np.abs(q[:, 0]), np.hypot(q[:, 0], q[:, 2] - zb)) - 2.0
        pl = smax(smax(pl, q[:, 2] - 3.0, 0.2), np.abs(q[:, 1]) - 0.32, 0.12)
        pl = sdf.smin(pl, sd_box(q, (0, -0.06, 3.16), (0.7, 0.22, 0.28), 0.08), 0.05)
        return sdf.smin(d, pl, 0.09) + nz

    for l in (0, 1, 2):
        A = [solid('hut_b', f, (-2.2, -0.35, -3.3), (2.2, 3.65, 3.5), 0.034, [9500, 3000, 650][l], MUD)]
        if l < 2:
            for i in range([5, 3][l]):
                x = -1.22 + (i - [2, 1][l]) * [0.13, 0.2][l]; A.append(tube(np.array([[x, 0.6, zw - 0.10], [x + 0.01, 1.0, zw - 0.098], [x, 1.45, zw - 0.10]]), 0.016, 5, WOOD))
            for i in range([13, 4][l]):
                y = 1.02 + (i - [6, 1.5][l]) * [0.052, 0.17][l]; xx = np.linspace(-0.45, 0.45, [16, 3][l]); A.append(tube(np.stack([xx - 1.22, np.full(len(xx), y) + wander(len(xx), 0.004, 4, g), zw - 0.10 + np.cos(np.pi * xx / 0.13 + np.pi * i) * 0.018], 1), 0.0095, [5, 3][l], WOOD, cap=(False, False)))
        A += xf(door_frame(dw, dh, l, 13, d=0.14, j=0.10), t=(0, 0.33, zw - 0.02))
        A += xf(plank_door(dw * 0.98, dh - 0.03, l, 17), rotm([0, 1, 0], np.radians(68)), (-dw / 2 + 0.02, 0.36, zw - 0.10))
        A.append(xf(sheet(np.array([[[-0.9, 0, 0], [0.9, 0, 0]], [[-0.9, 2.0, 0], [0.9, 2.0, 0]]], float), mat=MUD), t=(0, 0.3, -0.4)))
        # the horseshoe gable: three nested bent ribs with purlin ends poking through, as the rock-cut facades remember it
        th = np.linspace(-1, 1, [33, 13, 7][l])
        def rib(z, dr, r):
            v = np.abs(th); P = surf(np.where(th > 0, 0.0, 1.0), v); q = P.copy(); q[:, 2] = z; c = np.array([0, 1.9, z]); q = c + (q - c) * (1 - dr); q[np.abs(th) > 0.97, 1] -= 0.05
            return tube(q, r, [8, 5, 4][l], BAM, unorm=True, vscale=2.4)
        A += [rib(zf + 0.02, 0.045, 0.034), rib(zf - 0.12, 0.10, 0.028), rib(zw + 0.06, 0.13, 0.03)]
        if l < 2:
            for i in range([13, 7][l]):
                t = -0.9 + 1.8 * i / ([12, 6][l]); P = surf(np.array([0.0 if t > 0 else 1.0]), np.array([abs(t)]))[0]; c = np.array([0, 1.9, 0]); q = c + (P * [1, 1, 0] - c) * 0.925
                A.append(bamboo((q[0], q[1], zw - 0.1), (q[0], q[1], zf + 0.10 + 0.03 * (i % 3)), 0.021, l, i, node=0.3))
                if l == 0 and i % 2 == 0:
                    A += lashing((q[0], q[1], zf + 0.0), (0, 0, 1), 0.026, 0, 3, 0.006, i, cross=(q[1] - 1.9, -q[0], 0))
        # two veranda posts carry the front of the vault
        for s in (-1, 1):
            A += log((s * 1.72, 0.28, zf + 0.0), (s * 1.70, 1.30, zf - 0.02), 0.055, l, 80 + s, fork=0.12 if l < 2 else 0, bend=0.05)
            A += log((s * 1.80, 1.36, zf + 0.2), (s * 1.80, 1.36, zb), 0.045, l, 84 + s, bend=0.015)
            if l < 2:
                A += lashing((s * 1.73, 1.36, zf), (0, 1, 0), 0.062, l, 4, 0.007, s + 3, cross=(0, 0, 1))
        A += rafters(surf, np.linspace(0.02, 0.98, 23), l, 0.024, v=(0.02, 0.98), off=0.09, n=9)
        A += thatch(surf, 112, l, seed=23, courses=7, closed=False, thick=0.055, eave=0.28, eave_dens=1.1)
        # cut straw ends round the gable
        if l < 2:
            k = [2600, 420][l]; t = g.uniform(-1, 1, k); v = np.abs(t); P = surf(np.where(t > 0, 0.004, 0.996), v); n = norm((P - [0, 1.7, 0]) * [1, 1, 0]); dp = g.uniform(-0.06, 0.14, k)
            B = P + n * dp[:, None]; B[:, 2] = zf - g.uniform(0.05, 0.3, k); tn = np.stack([-n[:, 1], n[:, 0], n[:, 2]], 1)
            D = norm(np.array([0, 0, 1.0]) + n * g.normal(0.02, 0.07, k)[:, None] + tn * g.normal(0, 0.10, k)[:, None] - np.array([0, 0.10, 0]))
            A.append(blades(B, D, zf + g.uniform(0.02, 0.17, k) - B[:, 2], g.uniform(0.012, 0.026, k) * (1 if l == 0 else 2.6), THATCH, curl=0.05, seg=1, seed=3, side=tn, taper=0.6, face=n))
        A.append(gable_face(surf, zf - 0.02, l))
        A += ridge_cap(surf(np.array([0.0, 0.1, 0.2, 0.3]), np.zeros(4)) * [1, 1, 1] + [[0, 0.04, 0.12], [0, 0.03, 0], [0, 0.03, 0], [0, 0.0, -0.25]], l, 28, r=0.17)
        p.lod[l] = A
    c = [xf(boxz((4.0, 0.32, 4.2), mat='COL', bev=0.001), t=(0, 0.16, 0.9)), lathe([(2.0, 0.0), (2.0, 0.32), (0.01, 0.32)], 12, 'COL')]
    c[1] = xf(c[1], t=(0, 0, zb)); c.append(ramp(1.4, 0.32, 0.45, (0, 0, 3.0)))
    c += [xf(boxz((3.5, 3.2, 0.3), mat='COL', bev=0.001), t=(0, 1.8, zw - 0.12)), xf(boxz((0.28, 1.4, 3.2), mat='COL', bev=0.001), t=(1.6, 0.9, 0.4)), xf(boxz((0.28, 1.4, 3.2), mat='COL', bev=0.001), t=(-1.6, 0.9, 0.4)), xf(lathe([(1.72, 0.2), (1.72, 1.55)], 12, 'COL', a0=np.pi / 2, a1=np.pi * 1.5), t=(0, 0, zb)),
          xf(boxz((0.14, 1.3, 0.14), mat='COL', bev=0.001), t=(1.72, 0.9, zf)), xf(boxz((0.14, 1.3, 0.14), mat='COL', bev=0.001), t=(-1.72, 0.9, zf)), roofcol(surf, 12, 5)]
    p.col = c; p.ao = dict(dist=3.4, samples=64)
    p.empty('lamp.01', (0, 1.5, 0.6)); p.empty('fx.01', (0, 3.9, 0)); p.empty('socket.01', (0, 2.25, zf))
    return p


def gable_face(surf, z, l):
    """Closes the thickness of the straw at the front."""
    th = np.linspace(-1, 1, [49, 19, 9][l]); P = surf(np.where(th > 0, 0.004, 0.996), np.abs(th)); n = norm((P - [0, 1.7, 0]) * [1, 1, 0])
    j = 0.018 * vnoise(np.stack([th * 40, th * 0], -1))
    o = P + n * (0.105 + j)[:, None]; i = P - n * (0.075 - j)[:, None]; m = (o + i) / 2; o[:, 2] = z - 0.05; i[:, 2] = z - 0.04; m[:, 2] = z + 0.045
    Q = np.stack([o, m, i]); s = sheet(Q, np.stack([np.repeat(arclen(P)[None] * 1.0, 3, 0), np.repeat(np.array([0, 0.09, 0.18])[:, None], len(th), 1)], -1), THATCH, crease=80)
    f = np.cross(s.P[s.T[:, 1]] - s.P[s.T[:, 0]], s.P[s.T[:, 2]] - s.P[s.T[:, 0]])
    if f[:, 2].sum() < 0:
        s.T = s.T[:, ::-1]
    return s


def lean_to():
    p = Piece('lean_to'); g = rng(61)

    def surf(u, v):                  # single pitch, back edge high (-Z), eave to the front
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        x = (u - 0.5) * 4.0; z = -1.45 + v * 3.05
        y = 2.72 - 0.86 * v - 0.10 * np.sin(np.pi * v) * (1 + np.cos(x * 1.5)) * 0.8 - 0.08 * np.cos(x * 1.1 + 0.4) * v - np.maximum(v - 1, 0) * 1 + 0.035 * vnoise(np.stack([x, z], -1))
        return np.stack([x, y, z], -1)

    for l in (0, 1, 2):
        A = []
        for i, (x, z, h) in enumerate(((-1.75, -1.15, 2.48), (0.05, -1.2, 2.44), (1.72, -1.12, 2.50), (-1.72, 1.12, 1.80), (0.0, 1.16, 1.76), (1.76, 1.10, 1.78))):
            A += log((x, -0.25, z), (x + g.normal(0, 0.04), h, z + g.normal(0, 0.03)), 0.05 + 0.006 * (i % 3), l, 90 + i, fork=0.13 if l < 2 else 0, bend=0.05)
            if l < 2:
                A += lashing((x, h + 0.05, z), (0, 1, 0), 0.058, l, 4, 0.007, i, cross=(1, 0, 0))
        A.append(bamboo((-2.05, 2.55, -1.15), (2.05, 2.53, -1.17), 0.042, l, 1)); A.append(bamboo((-2.05, 1.87, 1.12), (2.05, 1.84, 1.13), 0.040, l, 2)); A.append(bamboo((-2.0, 2.24, 0.0), (2.0, 2.18, 0.0), 0.034, l, 3))
        for i in range([9, 5, 0][l]):
            u = 0.03 + 0.94 * i / ([8, 4, 1][l]); q = surf(np.array([u, u]), np.array([0.0, 1.0])); A.append(bamboo(q[0] - [0, 0.10, 0], q[1] - [0, 0.10, 0], 0.024, l, 10 + i))
        for i in range([7, 0, 0][l]):
            v = 0.06 + 0.88 * i / 6; q = surf(np.array([0.0, 0.5, 1.0]), np.full(3, v)) - [0, 0.065, 0]; A.append(tube(resample(q, n=7), 0.013, 5, BAM, unorm=True, vscale=3))
        # wattle screen across the back, half gone
        for i in range([9, 5, 0][l]):
            x = -1.72 + i * 3.44 / [8, 4, 1][l]; A.append(tube(np.array([[x, -0.1, -1.18], [x + 0.01, 0.7, -1.17], [x, 1.45 - 0.35 * (i / 8) ** 2, -1.18]]), 0.018, [6, 4, 3][l], WOOD))
        for i in range([24, 7, 0][l]):
            y = 0.06 + i * [0.052, 0.18, 1][l]; x1 = 1.72 - max(0, i / [24, 7, 1][l] - 0.35) * 2.6 * g.uniform(0.6, 1.2); xx = np.linspace(-1.78, x1, [44, 6, 2][l]); A.append(tube(np.stack([xx, y + wander(len(xx), 0.007, 4, g), -1.175 + np.cos(np.pi * (xx + 1.72) / 0.43 + np.pi * i) * 0.024], 1), [0.012, 0.03, 0.02][l], [5, 3, 3][l], WOOD, cap=(False, False)))
        A += thatch(surf, 72, l, seed=33, courses=5, closed=False, thick=0.055, eave=0.30, eave_dens=1.1, loose=1.5)
        # side edges and back edge
        if l < 2:
            k = [1500, 260][l]; s = g.choice([0.0, 1.0], k); v = g.uniform(0, 1, k); P = surf(s, v); sg = (s * 2 - 1)[:, None]
            A.append(blades(P + np.stack([-sg[:, 0] * 0.16, g.uniform(-0.03, 0.10, k), 0 * v], 1), norm(np.stack([sg[:, 0] * 0.8, -0.35 + 0 * v, 0.55 + g.normal(0, 0.2, k)], 1)), g.uniform(0.2, 0.36, k), g.uniform(0.012, 0.024, k) * (1 if l == 0 else 2.5), THATCH, seg=1, seed=8, taper=0.4, wind=(0, 0.1), face=np.stack([0 * v, 1 + 0 * v, 0.3 + 0 * v], 1), double=True))
            k = [900, 160][l]; u = g.uniform(0, 1, k); P = surf(u, 0 * u + 0.02); A.append(blades(P + np.stack([0 * u, g.uniform(-0.04, 0.10, k), 0 * u + 0.1], 1), norm(np.stack([g.normal(0, 0.15, k), -0.3 + 0 * u, -1 + 0 * u], 1)), g.uniform(0.16, 0.34, k), g.uniform(0.012, 0.024, k) * (1 if l == 0 else 2.5), THATCH, seg=1, seed=9, taper=0.4, face=np.stack([0 * u, 1 + 0 * u, 0 * u], 1), double=True))
        p.lod[l] = A
    p.col = [xf(boxz((0.14, 2.4, 0.14), mat='COL', bev=0.001), t=(x, 1.2, z)) for x, z in ((-1.75, 1.12), (0, 1.16), (1.76, 1.10))] + [xf(boxz((3.6, 1.2, 0.14), mat='COL', bev=0.001), t=(0, 0.6, -1.17)), roofcol(surf, 4, 3)]
    p.empty('lamp.01', (0, 1.6, 0)); p.empty('socket.01', (0, 1.75, 1.12))
    return p


def fence_3():
    p = Piece('fence_3'); g = rng(71)
    st = []
    x = -1.42
    while x < 1.44:
        st.append((x, g.uniform(0.92, 1.38), g.uniform(0.016, 0.026), g.normal(0, 0.035), g.normal(0, 0.03))); x += g.uniform(0.09, 0.17)
    broken = set(g.choice(len(st), 4, replace=False))
    for l in (0, 1, 2):
        A = []
        for s in (-1, 1):
            A += log((s * 1.46, -0.3, 0), (s * 1.46 + 0.01, 1.34, 0.01), 0.048, l, 100 + s, bend=0.03)
        for y, z in ((0.34, 0.045), (0.92, 0.05)):
            A.append(bamboo((-1.52, y, z), (1.52, y + 0.02, z), 0.024, l, int(y * 100), bend=0.006))
        for i, (x, h, r, tx, tz) in enumerate(st):
            if l == 2 and i % 2:
                continue
            if i in broken:
                h *= 0.55
            A.append(bamboo((x, -0.08, 0.005), (x + tx, h, tz), r * (1 if l < 2 else 1.8), l, i, node=0.26, bend=0.01, cap=l == 0))
            if l == 0:
                for y, z in ((0.34, 0.045), (0.92, 0.05)):
                    if h > y:
                        A += [tube(np.array([x + tx * y / h, y, 0.022]) + np.stack([np.linspace(-0.006, 0.006, 13) + 0.018 * np.sin(np.linspace(0, TAU * 1.5, 13)), 0.036 * np.cos(np.linspace(0, TAU * 1.5, 13)), 0.047 * np.sin(np.linspace(0, TAU * 1.5, 13))], 1), 0.0055, 4, ROPE, unorm=True, vscale=20, cap=(False, False))]
        # dry thorn brush stuffed along the foot
        if l < 2:
            for i in range([52, 14][l]):
                b = np.array([g.uniform(-1.45, 1.45), g.uniform(0, 0.12), g.uniform(-0.08, 0.10)]); d = norm(np.array([g.normal(0, 0.9), g.uniform(0.3, 1.0), g.normal(0, 0.35)])); L = g.uniform(0.25, 0.7); n = 5
                P = b + d * (np.linspace(0, L, n))[:, None] + np.stack([wander(n, 0.03, 2, g) for _ in range(3)], 1); A.append(tube(P, np.linspace(0.0055, 0.002, n), 3, WOOD, cap=(False, False), W=np.linspace(0, 0.25, n)))
                if l == 0:
                    for k in range(3):
                        q = P[1 + k]; A.append(tube(np.array([q, q + norm(d + g.normal(0, 0.8, 3)) * g.uniform(0.07, 0.2)]), [0.003, 0.0012], 3, WOOD, cap=(False, False), W=[0.1, 0.3]))
        p.lod[l] = A
    p.col = [xf(boxz((3.04, 1.25, 0.14), mat='COL', bev=0.001), t=(0, 0.6, 0.02))]
    p.ao = dict(dist=0.5, samples=48)
    return p


def gate_bamboo():
    p = Piece('gate_bamboo'); g = rng(81)
    for l in (0, 1, 2):
        A = []
        for s in (-1, 1):
            A += log((s * 1.42, -0.3, 0), (s * 1.40, 2.72, 0), 0.085, l, 110 + s, bend=0.02, taper=0.8)
            A += log((s * 1.42, -0.2, -0.55), (s * 1.41, 1.75, -0.04), 0.045, l, 114 + s, bend=0.03)
            if l < 2:
                A += lashing((s * 1.41, 1.70, -0.03), (0, 1, 0), 0.085, l, 5, 0.008, 3, cross=(0, 1, 0.6)); A += lashing((s * 1.40, 2.42, 0.03), (0, 1, 0), 0.080, l, 7, 0.008, 4, cross=(1, 0, 0)); A += lashing((s * 1.40, 2.66, 0.03), (0, 1, 0), 0.078, l, 4, 0.008, 5, cross=(1, 0, 0))
        A.append(bamboo((-1.95, 2.40, 0.09), (1.97, 2.44, 0.09), 0.046, l, 1, bend=0.006)); A.append(bamboo((-1.86, 2.70, 0.08), (1.88, 2.66, 0.08), 0.038, l, 2, bend=0.006))
        for i in range([13, 7, 0][l]):
            x = -1.32 + i * 2.64 / [12, 6, 1][l]; A.append(bamboo((x, 2.36, 0.045), (x + g.normal(0, 0.01), 2.76, 0.035), 0.013, max(l, 1), i, node=0.3))
        # toran of dried mango leaves on a slack cord
        xx = np.linspace(-1.38, 1.38, [30, 10, 5][l]); yy = 2.38 - 0.20 * np.abs(np.sin((xx + 1.38) / 2.76 * np.pi * 3)); A.append(rope(np.stack([xx, yy, 0 * xx + 0.145], 1), 0.007, l and 1))
        if l < 2:
            k = [46, 22][l]; xi = np.linspace(-1.34, 1.34, k); yi = np.interp(xi, xx, yy); D = norm(np.stack([g.normal(0, 0.22, k), -1 + 0 * xi, g.normal(0, 0.22, k)], 1))
            A += leafstrip(np.stack([xi, yi, 0 * xi + 0.145], 1), D, g.uniform(0.13, 0.20, k), 0.021, g, l)
            A += wrap_cloth((-1.41, 2.02, 0), (0, 1, 0), 0.082, 0.13, l, 3, tail=0.75); A += wrap_cloth((1.405, 2.10, 0), (0, 1, 0), 0.080, 0.11, l, 8, tail=0.55)
        # one leaf of the gate left hanging open, the other gone
        L_ = []
        for y in (0.22, 0.78, 1.34):
            L_.append(bamboo((0, y, 0), (1.24, y + 0.01, 0), 0.026, l, int(y * 50), bend=0.004))
        for i in range([10, 10, 5][l]):
            x = 0.05 + i * 1.14 / [9, 9, 4][l]; L_.append(bamboo((x, 0.08, 0.032), (x + g.normal(0, 0.012), 1.50 + g.normal(0, 0.03), 0.032), 0.021 * [1, 1, 1.6][l], max(l, 0), 30 + i, node=0.3, bend=0.006))
        L_.append(bamboo((0.03, 0.2, -0.035), (1.2, 1.36, -0.035), 0.022, l, 77, bend=0.004))
        if l == 0:
            for y in (0.22, 0.78, 1.34):
                for i in range(10):
                    x = 0.05 + i * 1.14 / 9; L_ += [tube(np.array([x, y, 0.016]) + np.stack([0.018 * np.sin(np.linspace(0, TAU * 1.5, 13)), 0.036 * np.cos(np.linspace(0, TAU * 1.5, 13)), 0.047 * np.sin(np.linspace(0, TAU * 1.5, 13))], 1), 0.0055, 4, ROPE, unorm=True, vscale=20, cap=(False, False))]
        A += xf(L_, rotm([0, 1, 0], np.radians(-52)), (-1.30, 0, 0.03))
        p.lod[l] = A
    R = rotm([0, 1, 0], np.radians(-52))
    p.col = [xf(boxz((0.2, 2.8, 0.2), mat='COL', bev=0.001), t=(s * 1.41, 1.4, 0)) for s in (-1, 1)] + [xf(boxz((3.8, 0.45, 0.14), mat='COL', bev=0.001), t=(0, 2.55, 0.07)), xf(xf(boxz((1.24, 1.45, 0.08), mat='COL', bev=0.001), t=(0.62, 0.8, 0)), R, (-1.30, 0, 0.03))]
    p.empty('socket.01', (0, 2.38, 0.12)); p.empty('lamp.01', (1.40, 2.0, 0.2))
    p.ao = dict(dist=0.6, samples=48)
    return p


def leafstrip(B, D, L, w, g, l):
    """Small dry lance leaves, folded on the midrib."""
    n = len(B); k = [5, 3][l]; u = np.linspace(0, 1, k); out = []
    side = norm(np.cross(D, norm(np.stack([g.normal(0, 0.4, n), 0 * L, 1 + 0 * L], 1)))); nr = np.cross(side, D)
    P, U, T, W = [], [], [], []
    cur = g.normal(0, 0.3, n)
    for i in range(k):
        hw = w * np.sin(np.pi * (0.06 + 0.9 * u[i])) ** 0.8
        c = B + D * (L * u[i])[:, None] + nr * (cur * L * u[i] ** 2)[:, None]
        P += [c - side * hw + nr * hw * 0.45, c, c + side * hw + nr * hw * 0.45]; W += [u[i] * 0.7 + 0.1] * 3
        U += [np.stack([0 * L, L * u[i]], 1), np.stack([0 * L + w, L * u[i]], 1), np.stack([0 * L + 2 * w, L * u[i]], 1)]
    P = np.stack(P, 1); U = np.stack(U, 1); m = 3 * k
    t = []
    for i in range(k - 1):
        for j in (0, 1):
            a = 3 * i + j; t += [[a, a + 1, a + 4], [a, a + 4, a + 3]]
    T = ((np.arange(n) * m)[:, None, None] + np.array(t)[None]).reshape(-1, 3)
    U = U + rng(5).uniform(0, 1, (n, 1, 2))
    a = Part(P.reshape(-1, 3), U.reshape(-1, 2), T, 'leaf_dry', np.tile(W, n), crease=180)
    return [a]
