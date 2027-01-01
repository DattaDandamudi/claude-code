"""The things people lived with: fire altar, seat, well, pots, baskets, cot, firewood, books, trough, bone stand, bells, boat, cart, bones."""
from parts import *
from kitout import Piece
from huts import diya, ramp

BRICK, ASH, CHAR, PALM, SKIN, CANE, BONE, CRACK, BRONZE, BRASS, COPPER, IRON = 'M_terracotta', 'ash', 'charcoal', 'palmleaf', 'deerskin', 'cane', 'M_bone', 'M_cracked_mud', 'M_bronze_aged', 'M_brass', 'M_copper', 'M_iron'
RX = lambda a: rotm([1, 0, 0], a)
RY = lambda a: rotm([0, 1, 0], a)
RZ = lambda a: rotm([0, 0, 1], a)


def col(w, h, d, t, R=None):
    return xf(boxz((w, h, d), mat='COL', bev=0.001), R, t)


# ------------------------------------------------------------------ bricks
def brick_batch(C, S, yaw, l, seed=0, mat=BRICK, chip=0.35, bev=0.007):
    """Many hand-made bricks at once. C centres, S (w,h,d) sizes, yaw per brick. Chamfered box, 44 triangles (12 at LOD1+)."""
    g = rng(seed); n = len(C); C, S = np.asarray(C, float), np.asarray(S, float)
    V, F = [], []
    sg = np.array([[x, y, z] for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)], float)
    if l > 0:
        V = sg * 0.5; B0 = np.zeros((8, 3))
        F = np.array([[0, 1, 3], [0, 3, 2], [4, 6, 7], [4, 7, 5], [0, 4, 5], [0, 5, 1], [2, 3, 7], [2, 7, 6], [0, 2, 6], [0, 6, 4], [1, 5, 7], [1, 7, 3]])
        # flat faces need own corners for hard edges: finish() splits by crease
    else:
        V = np.repeat(sg * 0.5, 3, 0); B0 = np.zeros((24, 3))
        for i in range(8):
            for a in range(3):
                for b in range(3):
                    if b != a:
                        B0[i * 3 + a, b] = -sg[i, b]
        # vertex (i,a) lies on the face normal to axis a
        F = []
        def quad(q, nrm):
            p = [V[k] * 1.0 + B0[k] * 0.05 for k in q]; f = np.cross(p[1] - p[0], p[2] - p[0]); q = q if np.dot(f, nrm) > 0 else q[::-1]; F.extend([[q[0], q[1], q[2]], [q[0], q[2], q[3]]] if len(q) == 4 else [[q[0], q[1], q[2]]])
        idx = lambda s: int((s[0] > 0) * 4 + (s[1] > 0) * 2 + (s[2] > 0))
        for a in range(3):
            o = [k for k in range(3) if k != a]
            for s in (-1, 1):
                q = []
                for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                    t = [0, 0, 0]; t[a] = s; t[o[0]] = u; t[o[1]] = v; q.append(idx(t) * 3 + a)
                nm = np.zeros(3); nm[a] = s; quad(q, nm)
        for a in range(3):          # edges parallel to a
            b, c = [k for k in range(3) if k != a]
            for sb in (-1, 1):
                for sc in (-1, 1):
                    t0 = [0, 0, 0]; t0[a] = -1; t0[b] = sb; t0[c] = sc; t1 = list(t0); t1[a] = 1
                    nm = np.zeros(3); nm[b] = sb; nm[c] = sc
                    quad([idx(t0) * 3 + b, idx(t1) * 3 + b, idx(t1) * 3 + c, idx(t0) * 3 + c], nm)
        for i in range(8):
            quad([i * 3, i * 3 + 1, i * 3 + 2], sg[i])
        F = np.array(F)
    m = len(V)
    P = V[None] * S[:, None] + B0[None] * (bev * g.uniform(0.7, 1.6, (n, 1, 1)))
    if l == 0:
        big = np.repeat(sg, 3, 0); cn = g.integers(0, 8, n); hit = g.random(n) < chip            # a knocked corner
        for i in np.flatnonzero(hit):
            k = slice(cn[i] * 3, cn[i] * 3 + 3); P[i, k] -= sg[cn[i]] * g.uniform(0.004, 0.018, 3)
        P += g.normal(0, 0.0012, P.shape)
    c, s = np.cos(yaw), np.sin(yaw)
    Q = np.stack([P[..., 0] * c[:, None] + P[..., 2] * s[:, None], P[..., 1], -P[..., 0] * s[:, None] + P[..., 2] * c[:, None]], -1) + C[:, None]
    T = ((np.arange(n) * m)[:, None, None] + F[None]).reshape(-1, 3)
    # uv per brick, random patch of the clay
    a = Part(P.reshape(-1, 3), np.zeros((n * m, 2)), T, mat, crease=30 if l else 80)
    a = Part(a.P[a.T].reshape(-1, 3), a.U[a.T].reshape(-1, 2), np.arange(len(a.T) * 3).reshape(-1, 3), mat, crease=a.crease)
    fn = np.abs(np.cross(a.P[1::3] - a.P[0::3], a.P[2::3] - a.P[0::3])); ax = np.repeat(np.argmax(fn, 1), 3); L = a.P
    U = np.where((ax == 0)[:, None], L[:, [2, 1]], np.where((ax == 1)[:, None], L[:, [0, 2]], L[:, [0, 1]]))
    off = np.repeat(g.uniform(0, 4, (n, 2)), len(F) * 3, 0)
    a.U = U + off; a.P = Q[np.repeat(np.arange(n), len(F) * 3), np.tile(F.ravel(), n)]
    # re-index identical corners inside each brick
    key = np.concatenate([np.repeat(np.arange(n), len(F) * 3)[:, None], np.tile(F.ravel(), n)[:, None], ax[:, None]], 1); _, fi, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    return Part(a.P[fi], a.U[fi], inv.reshape(-1, 3), mat, crease=a.crease)


def yajna_kunda():
    """Three outer steps (mekhala) rising round a square pit that narrows as it goes down, dry-laid in small bricks on mud."""
    p = Piece('yajna_kunda'); g = rng(5)
    bw, bh, bd = 0.235, 0.068, 0.115
    def ring(half, y, depth, seed, l, out=True):
        """one course of a square ring, outer face at half, laid flush"""
        gg = rng(seed); C, S, Y = [], [], []
        n = max(2, int(round(2 * half / bw))); w = 2 * half / n; sh = (seed % 2) * 0.5
        for side in range(4):
            for i in range(n + (1 if sh else 0)):
                a = -half + w * (i - sh); b = a + w; a, b = max(a, -half), min(b, half - (0 if False else 0))
                if b - a < 0.03 or gg.random() < 0.006:
                    continue
                cx = (a + b) / 2; off = half - depth / 2 + gg.normal(0, 0.003)
                x, z, r = [(cx, off, 0), (off, -cx, np.pi / 2), (-cx, -off, np.pi), (-off, cx, -np.pi / 2)][side]
                if abs(cx) > half - depth * 0.5 and side % 2:
                    continue
                C.append((x, y + bh / 2 + gg.normal(0, 0.0015), z)); S.append((b - a - 0.007, bh - 0.007, depth - 0.004)); Y.append(r + gg.normal(0, 0.012))
        return C, S, Y
    steps = [(1.5, 0.0, 0.30), (1.2, 0.30, 0.60), (0.9, 0.60, 0.90)]                     # half width, y0, y1
    pit = [(0.62, 0.90, 0.68), (0.48, 0.68, 0.46), (0.34, 0.46, 0.28)]                   # half opening, top, bottom
    for l in (0, 1, 2):
        A = []
        if l < 2:
            C, S, Y = [], [], []
            for k, (h, y0, y1) in enumerate(steps):
                nc = 4; dy = (y1 - y0) / nc
                for c in range(nc):
                    if l == 1 and c < nc - 1:
                        pass
                    a = ring(h - 0.004 * (c % 2), y0 + c * dy, bd, k * 10 + c, l); C += a[0]; S += [(s[0], dy - 0.007, s[2]) for s in a[1]]; Y += a[2]
                # tread: two more rows laid flat on the last course
                inner = steps[k + 1][0] if k < 2 else pit[0][0]
                h2 = h - bd
                j = 0
                while h2 > inner + 0.02:
                    d = min(bd, h2 - inner + (0.03 if k < 2 else 0)); a = ring(h2, y1 - dy, d, k * 10 + 7 + j, l); C += a[0]; S += [(s[0], dy - 0.007, s[2]) for s in a[1]]; Y += a[2]; h2 -= bd; j += 1
            for k, (h, yt, yb) in enumerate(pit):          # inner faces, lining the pit
                nc = 3; dy = (yt - yb) / nc
                for c in range(nc):
                    a = ring(h + bd, yb + c * dy, bd, 50 + k * 10 + c, l); C += a[0]; S += [(s[0], dy - 0.006, s[2]) for s in a[1]]; Y += a[2]
                if k < 2:
                    a = ring(h, yb - 0.004 - dy * 0 - bh * 0.9, h - pit[k + 1][0], 90 + k, l); C += a[0]; S += [(s[0], bh, s[2]) for s in a[1]]; Y += a[2]
            A.append(brick_batch(C, S, np.array(Y), l, 3))
            for k, (h, y0, y1) in enumerate(steps):        # mud bedding seen in the joints
                i = pit[0][0] + 0.03; e = 0.014
                A.append(sq_ring(h - e, i if k == 2 else steps[k + 1][0] - 0.05, y0 - 0.02, y1 - e, MUD))
            for h, yt, yb in pit:
                A.append(sq_wall(h + 0.012, yb - 0.02, yt - 0.012, MUD))
        else:
            for k, (h, y0, y1) in enumerate(steps):
                A.append(sq_ring(h, pit[0][0] if k == 2 else steps[k + 1][0] - 0.02, y0, y1, BRICK))
            A.append(sq_wall(0.62, 0.2, 0.9, BRICK))
        # ash bed, heaped in the middle and drifted over the lowest step
        n = [30, 12, 5][l]; x = np.linspace(-0.62, 0.62, n); X, Z = np.meshgrid(x, x); r = np.hypot(X, Z)
        Y_ = 0.40 + 0.12 * np.exp(-(r / 0.26) ** 2) + 0.035 * fbm(np.stack([X * 5, Z * 5], -1), 4) + 0.05 * smoothstep(0.35, 0.6, np.maximum(np.abs(X), np.abs(Z)))
        A.append(sheet(np.stack([X, Y_, Z], -1), mat=ASH, flip=True, crease=80))
        # charred samidh, laid square and collapsed
        k = [12, 7, 3][l]; gg = rng(8)
        for i in range(k):
            a = (i % 2) * np.pi / 2 + gg.normal(0, 0.22); y = 0.50 + 0.042 * (i // 2) * 0.9; o = gg.uniform(-0.14, 0.14); L = gg.uniform(0.34, 0.62); d = np.array([np.cos(a), gg.normal(0, 0.10), np.sin(a)]); c = np.array([-np.sin(a) * o, y, np.cos(a) * o])
            A += log(c - d * L / 2, c + d * L / 2, gg.uniform(0.018, 0.030), max(l, 0), 200 + i, CHAR, knob=0.22, bend=0.05, sides=[8, 6, 4][l])
        if l < 2:
            for i in range([26, 6][l]):
                a, r = gg.uniform(0, TAU), gg.uniform(0.05, 0.45); A.append(blob((np.cos(a) * r, 0.44 + 0.08 * np.exp(-(r / 0.26) ** 2), np.sin(a) * r), gg.uniform(0.012, 0.03), CHAR, sub=1, amp=0.3, seed=i, flat=0.4))
            # ladles (sruva, sruk) and a ghee pot on the east step; kusha grass strewn along the rim
            A += ladle((0.40, 0.925, 0.76), (0.98, 0.13, -0.10), 0.52, l, 1); A += ladle((0.30, 0.925, 0.70), (0.96, 0.12, 0.18), 0.44, l, 2, r=0.030)
            A.append(xf(pot([(0.015, 0), (0.06, 0.003), (0.092, 0.05), (0.094, 0.085), (0.066, 0.125), (0.05, 0.14), (0.066, 0.158)], l, 3, mat=BRASS, tk=0.004, wob=0.004), t=(-0.50, 0.90, 0.75)))
            A += diya((-0.74, 0.90, 0.74), l) + diya((0.75, 0.90, -0.74), l) + diya((-0.75, 0.90, -0.75), l)
            kk = [420, 80][l]; s = gg.integers(0, 4, kk); t = gg.uniform(-0.86, 0.86, kk); o = gg.normal(0.74, 0.06, kk); th = s * np.pi / 2
            B = np.stack([np.cos(th) * t + np.sin(th) * o, 0.903 + gg.uniform(0, 0.02, kk), -np.sin(th) * t + np.cos(th) * o], 1); D = norm(np.stack([np.cos(th), gg.normal(0.02, 0.04, kk), -np.sin(th)], 1) + gg.normal(0, 0.22, (kk, 3)) * [1, 0.1, 1])
            A.append(blades(B, D, gg.uniform(0.18, 0.36, kk), 0.004 * (1 if l == 0 else 3), THATCH, curl=0.08, seg=1, seed=4))
        p.lod[l] = A
    p.col = [ramp4(1.5, 0.9, 0.55)]
    p.empty('fx.01', (0, 0.56, 0)); p.empty('fx.02', (0, 1.3, 0)); p.empty('lamp.01', (0, 0.95, 0)); p.empty('socket.01', (0, 0.62, 0))
    p.ao = dict(dist=0.7, samples=72)
    return p


def sq_ring(o, i, y0, y1, mat):
    """Square ring: outer wall and top."""
    out = []
    for k in range(4):
        R = RY(k * np.pi / 2)
        out.append(xf(sheet(np.array([[[-o, y0, o], [o, y0, o]], [[-o, y1, o], [o, y1, o]]], float), mat=mat, crease=30), R))
        out.append(xf(sheet(np.array([[[-o, y1, o], [o, y1, o]], [[-i, y1, i], [i, y1, i]]], float), mat=mat, crease=30), R))
    return merge_same(out)


def sq_wall(h, y0, y1, mat):
    return merge_same([xf(sheet(np.array([[[-h, y0, -h], [h, y0, -h]], [[-h, y1, -h], [h, y1, -h]]], float), mat=mat, crease=30), RY(k * np.pi / 2)) for k in range(4)])


def ramp4(o, h, i):
    """Steps as a walkable pyramid with a lip, for the collider."""
    r = [(o, 0.0), (o, 0.10), (0.90, h), (i, h), (0.40, 0.42)]; P, T = [], []
    for a, y in r:
        P += [(-a, y, a), (a, y, a), (a, y, -a), (-a, y, -a)]
    for k in range(len(r) - 1):
        for j in range(4):
            a, b = k * 4 + j, k * 4 + (j + 1) % 4; T += [(a, b, b + 4), (a, b + 4, a + 4)]
    e = (len(r) - 1) * 4; T += [(e, e + 1, e + 2), (e, e + 2, e + 3)]
    P = np.array(P, float); return Part(P, P[:, [0, 2]], T, 'COL')


def ladle(c, d, L, l, seed=0, r=0.036):
    c, d = np.asarray(c, float), norm(d); e = c + d * L; n = [9, 4][min(l, 1)]
    P = resample([c, c + d * L * 0.5 + [0, 0.012, 0], e], n=n); out = [tube(P, np.linspace(0.008, 0.013, n), [8, 5][min(l, 1)], WOOD)]
    q = np.array([[0.004, -r * 0.75], [r * 0.7, -r * 0.55], [r, -0.004], [r * 1.02, 0.004], [r * 0.84, 0.002], [r * 0.55, -r * 0.35], [0.003, -r * 0.5]]); b = lathe(q, [14, 7][min(l, 1)], WOOD); b.P[:, 0] *= 1.25
    out.append(xf(b, basis(d) @ RY(np.pi / 2) if False else None, e + d * r * 0.9 + [0, 0.004, 0])); return out


# ------------------------------------------------------------------ Dadhichi's seat
def dadhichi_seat():
    p = Piece('dadhichi_seat'); g = rng(15)
    def slab(q):
        nz = 0.030 * vnoise(q * 1.3 + 2) + 0.014 * vnoise(q * 3.7) + 0.006 * vnoise(q * 9)
        a = sd_box(q, (0, 0.10, 0), (1.42, 0.22, 0.93), 0.07) + 0.05 * vnoise(q * [1.1, 0.2, 1.1] + 9)
        b = sd_box(q, (0.02, 0.38, -0.12), (1.04, 0.145, 0.68), 0.05) + 0.045 * vnoise(q * [1.3, 0.2, 1.3] + 4)
        back = np.linalg.norm((q - [-0.02, 0.62, -0.80]) / [0.86, 0.60, 0.17], axis=1) - 1; back = back * 0.17 + 0.03 * vnoise(q * 1.9)
        back = smax(back, 0.30 - q[:, 1], 0.03)
        d = np.minimum(sdf.smin(a, b, 0.02), back)
        dish = 0.045 * np.exp(-(((q[:, 0]) / 0.52) ** 2 + ((q[:, 2] - 0.02) / 0.40) ** 2)) * (q[:, 1] > 0.4)      # twelve years and a life of sitting
        chis = 0.004 * np.abs(np.sin(q[:, 0] * 41 + 2.5 * vnoise(q * 3))) * (np.abs(q[:, 2]) > 0.5)
        return d + nz + dish + chis
    def top(x, z):
        return 0.525 + 0.0 * x - 0.045 * np.exp(-((x / 0.52) ** 2 + ((z - 0.02) / 0.40) ** 2)) - 0.03 * vnoise(np.stack([x * 1.3, 0.52 * 1.3 + 0 * x, z * 1.3], -1) + 2)
    for l in (0, 1, 2):
        A = [solid('seat', slab, (-1.55, -0.2, -1.15), (1.55, 1.3, 1.15), 0.021, [9000, 2600, 500][l], STONE)]
        # kusha mat, woven flat, its ends frayed; then the blackbuck skin
        n, m = [46, 14, 6][l], [30, 10, 4][l]; X, Z = np.meshgrid(np.linspace(-0.74, 0.74, n), np.linspace(-0.55, 0.50, m)); Y = top(X, Z) + 0.020 + (0.006 * np.cos(X * 60) * np.cos(Z * 60) if l == 0 else 0) + 0.008 * vnoise(np.stack([X * 4, Z * 4], -1))
        Y -= 0.5 * np.maximum(np.abs(X) - 0.86, 0); A.append(sheet(np.stack([X, Y, Z], -1), mat=THATCH, flip=True, crease=80))
        if l < 2:
            k = [900, 160][l]; s = g.choice([-1, 1], k); z = g.uniform(-0.55, 0.50, k); A.append(blades(np.stack([s * 0.70, top(s * 0.7, z) + 0.02, z], 1), norm(np.stack([s * 1.0, g.normal(-0.12, 0.08, k), g.normal(0, 0.2, k)], 1)), g.uniform(0.06, 0.20, k), 0.007 * (1 if l == 0 else 3), THATCH, seg=2 if l == 0 else 1, seed=2, gravity=0.35))
            k = [500, 0][l]
            if k:
                x = g.uniform(-0.74, 0.74, k); s = g.choice([-1, 1], k); z = np.where(s > 0, 0.49, -0.54); A.append(blades(np.stack([x, top(x, z) + 0.018, z], 1), norm(np.stack([g.normal(0, 0.3, k), 0 * x, s * 1.0], 1)), g.uniform(0.02, 0.07, k), 0.006, THATCH, seg=1, seed=3))
        A += skin(l, top, g)
        # yoga-danda, water pot, beads left on the arm of the stone
        A += log((1.12, 0.31, 0.30), (0.98, 1.36, -0.62), 0.016, l, 33, WOOD, bend=0.02)
        if l < 2:
            c = np.array([0.975, 1.36, -0.62]); A.append(tube(resample([c + [-0.17, 0.01, 0.03], c + [-0.06, -0.012, 0.01], c + [0.06, -0.012, -0.01], c + [0.17, 0.02, -0.03]], n=[14, 6][l]), 0.017, [9, 5][l], WOOD, round_cap=[3, 0][l]))
            A += lashing((0.978, 1.335, -0.615), (0.14, -1, 0.9), 0.018, l, 5, 0.004, 5)
        A.append(xf(pot([(0.02, 0), (0.07, 0.004), (0.115, 0.055), (0.122, 0.10), (0.09, 0.155), (0.042, 0.178), (0.038, 0.215), (0.060, 0.232)], l, 6, mat=COPPER, tk=0.004, wob=0.006), t=(-1.17, 0.315, 0.34)))
        if l < 2:
            sp = resample([[-1.055, 0.40, 0.34], [-0.99, 0.43, 0.345], [-0.955, 0.50, 0.35]], n=6); A.append(tube(sp, np.linspace(0.020, 0.009, 6), [9, 5][l], COPPER))
            th = np.linspace(0.15 * np.pi, 0.85 * np.pi, [13, 6][l]); A.append(tube(np.stack([-1.17 + 0 * th, 0.53 + 0.10 * np.sin(th), 0.34 + 0.055 * np.cos(th)], 1), 0.005, [6, 4][l], COPPER))
        if l == 0:
            nb = 54; th = np.linspace(0, TAU, nb + 1)[:-1]; r = 0.115 + 0.02 * np.sin(th * 2 + 1) + 0.012 * np.sin(th * 5)
            for i in range(nb):
                x, z = 0.80 + np.cos(th[i]) * r[i] * 1.15, 0.32 + np.sin(th[i]) * r[i]; A.append(blob((x, top(x, z) + 0.012, z), 0.0085, WOOD, sub=1, amp=0.25, freq=3, seed=i))
        if l < 2:
            A += diya((-0.86, 0.505, 0.42), l) + diya((-1.28, 0.31, -0.40), l)
            for i in range([16, 5][l]):     # stones set round the foot
                a = g.uniform(0, TAU); A.append(blob((np.cos(a) * 1.5, 0.02, np.sin(a) * 1.02), g.uniform(0.04, 0.10), 'M_sandstone_buff', sub=[2, 1][l], amp=0.2, seed=i, squash=(1, 0.7, 1), flat=0.35))
        p.lod[l] = A
    p.col = [ramp4_(1.42, 0.92, 0.30), col(2.05, 0.24, 1.32, (0.02, 0.40, -0.12)), col(1.6, 0.9, 0.26, (-0.02, 0.75, -0.80))]
    p.empty('socket.01', (0, 0.52, 0.0)); p.empty('fx.01', (0, 0.75, 0)); p.empty('lamp.01', (0, 1.0, 0.5))
    p.ao = dict(dist=0.6, samples=64)
    return p


def ramp4_(x, z, h):
    P = np.array([(-x - 0.08, 0, z + 0.08), (x + 0.08, 0, z + 0.08), (x + 0.08, 0, -z - 0.08), (-x - 0.08, 0, -z - 0.08), (-x, h, z), (x, h, z), (x, h, -z), (-x, h, -z)], float)
    T = []
    for j in range(4):
        a, b = j, (j + 1) % 4; T += [(a, b, b + 4), (a, b + 4, a + 4)]
    return Part(P, P[:, [0, 2]], T + [(4, 5, 6), (4, 6, 7)], 'COL')


def skin(l, top, g):
    """A whole blackbuck hide laid hair-up: neck to the back, legs splayed, belly edge curling."""
    n, m = [40, 16, 7][l], [52, 20, 8][l]
    v = np.linspace(0, 1, m); u = np.linspace(-1, 1, n)
    # half width along the hide: rump, hind legs, waist, fore legs, neck
    w = 0.30 + 0.05 * np.sin(np.pi * v) - 0.16 * smoothstep(0.80, 0.98, v) + 0.17 * np.exp(-((v - 0.09) / 0.055) ** 2) + 0.16 * np.exp(-((v - 0.76) / 0.05) ** 2) - 0.20 * np.exp(-(v / 0.03) ** 2)
    U, V = np.meshgrid(u, v); W = np.interp(V, v, w)
    e = 1 + 0.04 * vnoise(np.stack([V * 22, np.sign(U) * 3], -1)); X = U * W * e; Z = 0.60 - 1.28 * V + 0.05 * np.abs(U) ** 2 * np.cos(V * 9)
    a = 0.10; X, Z = X * np.cos(a) - Z * np.sin(a) * 0.4, Z + X * np.sin(a)
    Y = top(X, np.clip(Z, -0.62, 0.52)) + 0.036 + 0.013 * vnoise(np.stack([X * 6, Z * 6], -1)) + 0.03 * np.abs(U) ** 5 * vnoise(np.stack([V * 9, np.sign(U)], -1)).clip(-0.4, 1)
    ov = np.maximum(Z - 0.50, 0); Y = Y - ov * 1.5; Z = np.minimum(Z, 0.555)                 # falls over the front edge
    bk = np.maximum(-0.56 - Z, 0); Y = Y + bk * 1.6; Z = np.maximum(Z, -0.60 + 0.03 * V)     # and climbs the back slab
    uv = np.stack([(U * 0.5 + 0.5) * 0.98 + 0.01, V * 0.98 + 0.01], -1)
    P = np.stack([X, Y, Z], -1)
    f = sheet(P, uv, SKIN, crease=180); b = sheet(P - [0, 0.006, 0], uv * 0 + [0.02, 0.5], SKIN, flip=True, crease=180)
    if np.cross(f.P[f.T[:, 1]] - f.P[f.T[:, 0]], f.P[f.T[:, 2]] - f.P[f.T[:, 0]])[:, 1].sum() < 0:
        f.T, b.T = f.T[:, ::-1], b.T[:, ::-1]
    out = [f, b]
    if l == 0:          # hair standing off the rim
        k = 1500; vv = g.uniform(0.02, 0.98, k); s = g.choice([-1, 1], k); j = (vv * (m - 1)).astype(int); c = np.where(s > 0, n - 1, 0); B = P[j, c] + (P[np.minimum(j + 1, m - 1), c] - P[j, c]) * ((vv * (m - 1)) - j)[:, None]
        D = norm((P[j, c] - P[j, n // 2]) * [1, 0.2, 1]) + np.stack([0 * vv, g.uniform(-0.3, 0.3, k), g.normal(0.35, 0.3, k)], 1); out.append(blades(B, norm(D), g.uniform(0.012, 0.035, k), 0.004, SKIN, seg=1, seed=9, U0=np.stack([np.where(s > 0, 0.97, 0.03), vv], 1), uvs=(0.002, 0.2)))
    return out


# ------------------------------------------------------------------ vessels, baskets
MATKA = [(0.03, 0), (0.12, 0.006), (0.205, 0.075), (0.245, 0.17), (0.232, 0.265), (0.165, 0.345), (0.098, 0.378), (0.092, 0.405), (0.128, 0.432)]
JAR = [(0.03, 0), (0.09, 0.005), (0.15, 0.10), (0.165, 0.24), (0.14, 0.36), (0.075, 0.44), (0.055, 0.50), (0.075, 0.545)]
BOWL = [(0.03, 0), (0.06, 0.004), (0.12, 0.05), (0.155, 0.10), (0.165, 0.115)]
LOTA = [(0.02, 0), (0.055, 0.004), (0.085, 0.045), (0.086, 0.08), (0.055, 0.118), (0.045, 0.135), (0.062, 0.152)]


def sc(pr, k):
    return [(a * k, b * k) for a, b in pr]


def coil(c, r, l, seed=0):
    """Twisted straw ring a round pot sits on."""
    th = np.linspace(0, TAU, [25, 11, 6][l]); return tube(np.asarray(c, float) + np.stack([np.cos(th) * r, 0 * th, np.sin(th) * r], 1), 0.030, [8, 5, 3][l], THATCH, cap=(False, False), prof=1 + 0.10 * np.sin(np.linspace(0, TAU, [9, 6, 4][l]) * 3 + np.arange(len(th))[:, None] * 0.9))


def pots_a():
    p = Piece('pots_a'); L = [(-0.42, -0.10, 1.15, MATKA, 1), (0.16, -0.28, 1.3, MATKA, 2), (0.62, 0.06, 0.95, MATKA, 3), (-0.02, 0.26, 0.9, JAR, 4), (0.36, 0.40, 1.0, LOTA, 5), (-0.62, 0.36, 1.0, BOWL, 6), (-0.36, 0.45, 0.8, LOTA, 7)]
    for l in (0, 1, 2):
        A = []
        for x, z, k, pr, s in L:
            y = 0.0
            if pr is MATKA:
                A.append(coil((x, 0.030, z), 0.13 * k, l, s)); y = 0.032
            a = pot(sc(pr, k), l, s, wob=0.03); A.append(xf(a, euler(0.03 * (s % 3 - 1), s * 1.3, 0.03 * (s % 2)), (x, y, z)))
            if l == 0 and pr is MATKA:                  # comb-impressed band and a cord
                th = np.linspace(0, TAU, 41); A.append(tube(np.stack([x + np.cos(th) * 0.198 * k, y + 0.312 * k + 0.003 * np.sin(th * 13), z + np.sin(th) * 0.198 * k], 1), 0.005, 4, CLAY, cap=(False, False)))
        # lids: a clay saucer on one mouth, cloth tied over another
        A.append(xf(lathe([(0.004, 0.035), (0.02, 0.05), (0.03, 0.045), (0.02, 0.03), (0.13, 0.012), (0.15, 0.0)][::-1], [24, 12, 7][l], CLAY), euler(0.05, 0, 0.06), (-0.42, 0.032 + 0.435 * 1.15, -0.10)))
        if l < 2:
            n = [33, 13][l]; m = [9, 5][l]; th = np.linspace(0, TAU, n); r = np.linspace(0, 1, m); R_, T_ = np.meshgrid(r, th, indexing='ij'); k = 1.3
            Rr = np.where(R_ < 0.6, R_ / 0.6 * 0.172, 0.172 + (R_ - 0.6) * 0.05 + 0.02 * np.sin(T_ * 9) * (R_ - 0.6) / 0.4); Yy = np.where(R_ < 0.6, 0.012 * np.cos(R_ / 0.6 * np.pi / 2) - 0.008, -(R_ - 0.6) / 0.4 * (0.085 + 0.02 * np.sin(T_ * 4)))
            P = np.stack([0.16 + np.cos(T_) * Rr, 0.032 + 0.437 * k + Yy, -0.28 + np.sin(T_) * Rr], -1); s = sheet(P, np.stack([np.cos(T_) * R_ * 0.3, np.sin(T_) * R_ * 0.3], -1), CLOTH, crease=180, double=True); A += s
            t = np.linspace(0, TAU, n); A.append(rope(np.stack([0.16 + np.cos(t) * 0.180, 0.032 + 0.437 * k - 0.032 + 0 * t, -0.28 + np.sin(t) * 0.180], 1), 0.006, l, cap=False))
        p.lod[l] = A
    p.col = [xf(lathe([(0.22 * k, 0), (0.25 * k, 0.45 * k), (0.01, 0.46 * k)], 8, 'COL'), t=(x, 0, z)) for x, z, k, pr, s in L if pr in (MATKA, JAR)]
    p.ao = dict(dist=0.45, samples=64); p.empty('socket.01', (-0.02, 0.5, 0.26))
    return p


def pots_b():
    """Three stacked, one on its side, one broken open."""
    p = Piece('pots_b'); g = rng(25)
    for l in (0, 1, 2):
        A = [coil((-0.45, 0.03, -0.12), 0.15, l)]
        y = 0.032
        for k, s in ((1.25, 11), (0.95, 12), (0.68, 13)):
            A.append(xf(pot(sc(MATKA, k), l, s, wob=0.03), euler(0.02 * (s - 12), s, 0.025), (-0.45 + (s - 11) * 0.008, y, -0.12))); y += 0.405 * k
        A.append(xf(pot(sc(MATKA, 1.05), l, 14, wob=0.03, inner=0.8), euler(0, 0.6, 0) @ RZ(np.radians(101)), (0.30, 0.245, -0.18)))
        # broken jar: a wall that stops at a jagged line, and its sherds
        n = [56, 20, 9][l]; m = [15, 8, 4][l]; pr = resample(np.c_[np.array(sc(MATKA, 1.2)), np.zeros(len(MATKA))], n=m)[:, :2]; th = np.linspace(0, TAU, n + 1)
        gf = rng(251); ka = np.sort(gf.uniform(0, TAU, 9)); kh = gf.uniform(0.14, 0.40, 9) + 0.07 * np.cos(ka - 2.2); cut = np.interp(th, np.r_[ka[-1] - TAU, ka, ka[0] + TAU], np.r_[kh[-1], kh, kh[0]]) + 0.012 * vnoise(np.stack([np.sin(th) * 6, np.cos(th) * 6], -1)); cut[-1] = cut[0]      # straight fracture runs between a few uneven peaks
        P, Q = [], []
        for i in range(m):
            h = pr[i, 1] / pr[-1, 1]; hh = np.minimum(h, cut / 0.5); rr = np.interp(hh * pr[-1, 1], pr[:, 1], pr[:, 0]); P.append(np.stack([np.sin(th) * rr, hh * pr[-1, 1], np.cos(th) * rr], 1)); Q.append(np.stack([np.sin(th) * np.maximum(rr - 0.013, 0.004), hh * pr[-1, 1] + (0.012 if i == 0 else 0), np.cos(th) * np.maximum(rr - 0.013, 0.004)], 1))
        G = np.array(P + Q[::-1]); G[0] = [0, 0, 0] if False else G[0]; b = sheet(G, mat=CLAY, crease=50); A.append(xf(b, euler(0.12, 0, 0.10), (0.42, 0.0, 0.36)))
        A.append(xf(fan(np.stack([np.cos(np.linspace(0, TAU, 13)[:-1]) * 0.05, np.zeros(12), -np.sin(np.linspace(0, TAU, 13)[:-1]) * 0.05], 1), CLAY), t=(0.42, 0.012, 0.36)))
        for i in range([15, 6, 0][l]):
            a = g.uniform(0, TAU); r = g.uniform(0.30, 0.62); s = g.uniform(0.035, 0.095); q = [3, 2][l] + 2; uu, vv = np.meshgrid(np.linspace(-1, 1, q), np.linspace(-1, 1, q)); jx = uu + g.uniform(-0.28, 0.28, uu.shape); jz = vv + g.uniform(-0.28, 0.28, vv.shape); yy = -0.20 * (jx ** 2 + jz ** 2)
            o = np.stack([jx * s, yy * s, jz * s], -1); up = sheet(o + [0, 0.011, 0], mat=CLAY, flip=True, crease=60); dn = sheet(o, mat=CLAY, crease=60); rm = np.concatenate([np.arange(q), np.arange(1, q) * q + q - 1, (q * q - 2) - np.arange(q - 1), (np.arange(1, q - 1) * q)[::-1]]); rm = np.r_[rm, rm[0]]
            sd = sheet(np.stack([(o + [0, 0.011, 0]).reshape(-1, 3)[rm], o.reshape(-1, 3)[rm]]), mat=CLAY, crease=50); f = np.cross(sd.P[sd.T[:, 1]] - sd.P[sd.T[:, 0]], sd.P[sd.T[:, 2]] - sd.P[sd.T[:, 0]])
            if (f * sd.P[sd.T[:, 0]]).sum() < 0:
                sd.T = sd.T[:, ::-1]
            A += xf([up, dn, sd], euler(g.normal(0, 0.25) + (np.pi if i % 3 == 0 else 0), g.uniform(0, 6), g.normal(0, 0.25)), (0.42 + np.cos(a) * r, 0.022, 0.36 + np.sin(a) * r * 0.8))
        p.lod[l] = A
    p.col = [xf(lathe([(0.27, 0), (0.30, 0.45), (0.17, 1.2), (0.01, 1.2)], 8, 'COL'), t=(-0.45, 0, -0.12)), col(0.5, 0.45, 0.45, (0.30, 0.22, -0.18)), xf(lathe([(0.25, 0), (0.29, 0.3), (0.01, 0.3)], 8, 'COL'), t=(0.42, 0, 0.36))]
    p.ao = dict(dist=0.45, samples=64)
    return p


def baskets():
    p = Piece('baskets'); g = rng(27)
    b1 = lambda h: (0.20 + 0.10 * np.sin(h * np.pi * 0.62) - 0.02 * h, 0.012 + 0.34 * h)
    b2 = lambda h: (0.13 + 0.11 * h ** 0.7, 0.012 + 0.16 * h)
    for l in (0, 1, 2):
        A = xf(weave_basket(b1, l, 1, stakes=25, strip=0.026), t=(-0.34, 0, -0.10))
        A += xf(weave_basket(b2, l, 2, stakes=21, strip=0.022), t=(0.30, 0, 0.26))
        A += xf(weave_basket(b1, l, 3, stakes=23, strip=0.028), euler(0, 0.9, 0) @ RZ(np.radians(-96)), (0.12, 0.275, -0.36))
        # millet husks in one, dried flowers and kindling in another
        n = [14, 7, 4][l]; X, Z = np.meshgrid(np.linspace(-0.25, 0.25, n), np.linspace(-0.25, 0.25, n)); r = np.hypot(X, Z); k = np.minimum(1, 0.255 / np.maximum(np.maximum(np.abs(X), np.abs(Z)) * 1.0, 1e-6)); s = np.maximum(np.abs(X), np.abs(Z)) / np.maximum(r, 1e-6); Y = 0.235 + 0.07 * np.exp(-(r / 0.16) ** 2) + 0.01 * vnoise(np.stack([X * 20, Z * 20], -1))
        A.append(xf(sheet(np.stack([X * s * 1.05, Y, Z * s * 1.05], -1), mat=THATCH, flip=True, crease=80), t=(-0.34, 0, -0.10)))
        if l < 2:
            kk = [320, 60][l]; a = g.uniform(0, TAU, kk); r = 0.22 * np.sqrt(g.random(kk)); A.append(blades(np.stack([-0.34 + np.cos(a) * r, 0.245 + 0.07 * np.exp(-(r / 0.16) ** 2), -0.10 + np.sin(a) * r], 1), norm(g.normal(size=(kk, 3)) * [1, 0.35, 1] + [0, 0.15, 0]), g.uniform(0.03, 0.09, kk), 0.006 * (1 if l == 0 else 2.5), THATCH, seg=1, seed=2))
            for i in range([16, 6][l]):
                a = 0.5 + g.normal(0, 0.25); c = np.array([0.30 + g.uniform(-0.10, 0.10), 0.05 + i * 0.006 * [1, 2.6][l], 0.26 + g.uniform(-0.12, 0.12)]); d = np.array([np.cos(a), g.normal(0.08, 0.05), np.sin(a)]); A.append(tube(np.array([c - d * 0.24, c + [0, 0.01, 0], c + d * 0.24]), g.uniform(0.006, 0.013), [6, 4][l], WOOD))
            # winnowing tray leaning on the tall basket
            n, m = [17, 7][l], [13, 5][l]; U, V = np.meshgrid(np.linspace(-1, 1, n), np.linspace(0, 1, m)); X = U * (0.24 - 0.03 * V); Zt = V * 0.42; Y = 0.075 * smoothstep(0.62, 1.0, np.abs(U)) * (0.25 + 0.75 * V) + 0.085 * smoothstep(0.72, 1, V) + 0.0025 * np.cos(U * 40) * np.cos(V * 34)
            t = sheet(np.stack([X, Y, Zt], -1), np.stack([U * 1.6, V * 3], -1), CANE, flip=True, double=True, crease=80); A += xf(t, RY(-0.35) @ RX(np.radians(-66)), (-0.62, 0.02, 0.30))
        p.lod[l] = A
    p.col = [xf(lathe([(0.24, 0), (0.29, 0.34), (0.01, 0.34)], 8, 'COL'), t=(-0.34, 0, -0.10)), col(0.42, 0.18, 0.42, (0.30, 0.09, 0.26)), col(0.5, 0.5, 0.5, (0.22, 0.25, -0.36), RY(0.9))]
    p.ao = dict(dist=0.35, samples=64)
    return p


# ------------------------------------------------------------------ cot, firewood, books, trough, bone stand
def cot():
    p = Piece('cot'); g = rng(29); LX, LZ, H = 0.93, 0.44, 0.44
    def sagf(x, z):
        return H - 0.085 * np.clip(1 - (x / LX) ** 2, 0, 1) * np.clip(1 - (z / LZ) ** 2, 0, 1)
    leg = [(0.030, 0.0), (0.034, 0.03), (0.026, 0.05), (0.038, 0.10), (0.024, 0.14), (0.028, 0.20), (0.044, 0.29), (0.036, 0.33), (0.042, 0.36), (0.042, 0.47), (0.034, 0.485), (0.040, 0.50), (0.030, 0.525), (0.002, 0.535)]
    for l in (0, 1, 2):
        A = []
        for sx in (-1, 1):
            for sz in (-1, 1):
                pr = resample(np.c_[np.array(leg), np.zeros(len(leg))], n=[34, 12, 5][l])[:, :2]; A.append(xf(lathe(pr, [14, 8, 4][l], WOOD, vscale=1), None, (sx * LX, 0, sz * LZ)))
            A += log((sx * LX, H - 0.03, -LZ), (sx * LX, H - 0.03, LZ), 0.024, l, 130 + sx, bend=0.004, taper=1)
        for sz in (-1, 1):
            A += log((-LX, H - 0.01, sz * LZ), (LX, H - 0.01, sz * LZ), 0.027, l, 134 + sz, bend=0.004, taper=1)
        if l < 2:
            # diagonal over-under web in paired cords, then the foot lacing that keeps it taut
            sp = [0.034, 0.07][l]; w = [0.0125, 0.03][l]; x_foot = 0.70
            for d in (0, 1):
                c0 = np.arange(-2.0, 2.0, sp)
                for j, c in enumerate(c0):
                    s = np.linspace(-0.44, 0.44, [27, 7][l]); x = c + (s if d == 0 else -s) * 1.0; m = (x > -LX + 0.01) & (x < x_foot)
                    if m.sum() < 2:
                        continue
                    z = s[m]; x = x[m]; y = sagf(x, z) + (0.0034 * np.sign(np.sin((x - z if d == 0 else x + z) / sp * np.pi / 2 + d * np.pi / 1 + j * np.pi / 2)) if l == 0 else 0.002 * d)
                    dv = norm(np.array([1.0, 0, 1.0]) if d == 0 else np.array([-1.0, 0, 1.0])); sd = np.cross([0, 1, 0], dv) * w / 2; P = np.stack([x, y, z], 1); Q = np.stack([P - sd, P + [0, 0.0035, 0], P + sd], 0) if l == 0 else np.stack([P - sd, P + sd], 0)
                    a = arclen(P) / 0.07 + g.uniform(); uv = np.stack([np.repeat(np.linspace(0, 1, len(Q))[:, None], len(P), 1), np.repeat(a[None], len(Q), 0)], -1); t = sheet(Q, uv, ROPE, crease=180)
                    if np.cross(t.P[t.T[:, 1]] - t.P[t.T[:, 0]], t.P[t.T[:, 2]] - t.P[t.T[:, 0]])[:, 1].sum() < 0:
                        t.T = t.T[:, ::-1]
                    A.append(t)
                    if l == 0 and j % 1 == 0:
                        b = t.copy(); b.T = b.T[:, ::-1]; b.P = b.P - [0, 0.002, 0]; A.append(b)
            A.append(rope(np.stack([np.full(12, x_foot + 0.005), sagf(np.full(12, x_foot), np.linspace(-0.43, 0.43, 12)), np.linspace(-0.43, 0.43, 12)], 1), 0.010, l))
            zz = np.linspace(-0.41, 0.41, [23, 9][l]); P = np.stack([np.where(np.arange(len(zz)) % 2 == 0, x_foot, LX + 0.02), np.where(np.arange(len(zz)) % 2 == 0, sagf(x_foot, zz), H - 0.0), zz], 1); A.append(tube(np.repeat(P, 2, 0)[1:-1] + np.tile([[0, 0, 0], [0, 0.001, 0.002]], (len(P) - 1, 1)), 0.0055, [5, 3][l], ROPE, unorm=True, vscale=14))
            if l == 0:        # cords turned round the side rails
                for sz in (-1, 1):
                    A += [xf(q, None, (0, 0, 0)) for x in np.arange(-0.86, 0.66, 0.068) for q in lashing((x, H - 0.01, sz * LZ), (1, 0, 0), 0.027, 0, 1.6, 0.0055, int(x * 100))]
        else:
            X, Z = np.meshgrid(np.linspace(-LX, LX, 5), np.linspace(-LZ, LZ, 3)); A += sheet(np.stack([X, sagf(X, Z), Z], -1), np.stack([X * 8, Z * 8], -1), ROPE, flip=True, double=True)
        # a folded blanket at the head
        n = [22, 9, 4][l]; X, Z = np.meshgrid(np.linspace(-0.88, -0.42, n), np.linspace(-0.36, 0.36, [26, 9, 4][l]))
        for k in range([4, 2, 1][l]):
            y = sagf(X, Z) + 0.012 + k * [0.017, 0.03, 0][l] + 0.010 * vnoise(np.stack([X * 7 + k * 3, Z * 7], -1)); ed = np.minimum(np.minimum(X + 0.88, -0.42 - X) / 0.05, 1); y = y - 0.010 * (1 - ed) ** 2
            j = 0.012 * vnoise(np.stack([Z * 5 + k * 7, X * 0], -1)); A += sheet(np.stack([X + j, y, Z * (1 - 0.02 * k)], -1), mat=CLOTH, flip=True, double=True, crease=180)
        if l < 2:
            for k in range([4, 2][l]):        # rounded fold edges
                z = np.linspace(-0.355, 0.355, [16, 6][l]) * (1 - 0.02 * k); A.append(tube(np.stack([np.full(len(z), -0.415) + 0.012 * vnoise(np.stack([z * 5 + k * 7, 0 * z], -1)), sagf(-0.42, z) + 0.008 + k * [0.017, 0.03][l], z], 1), [0.0085, 0.014][l], 6, CLOTH))
        p.lod[l] = A
    p.col = [col(1.92, 0.10, 0.94, (0, 0.40, 0))] + [col(0.07, 0.4, 0.07, (sx * LX, 0.2, sz * LZ)) for sx in (-1, 1) for sz in (-1, 1)]
    p.ao = dict(dist=0.4, samples=64)
    return p


def split_log(L, r, l, seed):
    """Cleft billet: two flat split faces and a bark arc."""
    g = rng(seed); a = g.uniform(1.3, 2.7); n = [7, 4, 3][l]; th = np.linspace(-a / 2, a / 2, n); sec = np.vstack([[[0, 0]], np.stack([np.cos(th), np.sin(th)], 1)]) * r; sec -= sec.mean(0)
    m = [7, 3, 2][l]; z = np.linspace(-L / 2, L / 2, m); S = np.repeat(sec[None], m, 0) * (1 + 0.10 * vnoise(np.stack(np.broadcast_arrays(z[:, None] * 3 + seed, np.arange(n + 1)[None] * 1.7), -1)))[..., None]
    bow = np.stack([wander(m, 0.010, 3, g), wander(m, 0.010, 3, g)], 1) * (l < 2); P = np.concatenate([S + bow[:, None], np.repeat(z[:, None, None], n + 1, 1)], -1)
    bark = sheet(P[:, 1:], np.stack([np.repeat((th * r)[None], m, 0), np.repeat(z[:, None], n, 1)], -1) + g.uniform(0, 5, 2), 'M_bark_banyan', crease=60)
    f1 = sheet(P[:, [n, 0]], np.stack([np.repeat(np.array([[0, r]]), m, 0), np.repeat(z[:, None], 2, 1)], -1) + g.uniform(0, 5, 2), WOOD, crease=40); f2 = sheet(P[:, [0, 1]], np.stack([np.repeat(np.array([[0, r]]), m, 0), np.repeat(z[:, None], 2, 1)], -1) + g.uniform(0, 5, 2), WOOD, crease=40)
    ends = [fan(P[0], WOOD, flip=True, crease=30), fan(P[-1], WOOD, crease=30)]
    out = [bark, f1, f2] + ends
    c = P.reshape(-1, 3).mean(0)
    for q in out[:3]:
        f = np.cross(q.P[q.T[:, 1]] - q.P[q.T[:, 0]], q.P[q.T[:, 2]] - q.P[q.T[:, 0]]); 
        if (f * ((q.P[q.T].mean(1) - c) * [1, 1, 0])).sum() < 0:
            q.T = q.T[:, ::-1]
    return out


def firewood():
    p = Piece('firewood'); g0 = rng(35)
    lay = []
    y = 0.055; row = 0
    while y < 0.70:
        x = -0.74 + (row % 2) * 0.05
        while x < 0.76 - 0.25 * max(0, y - 0.4):
            r = g0.uniform(0.052, 0.082); lay.append((x + r * 0.8, y + g0.uniform(-0.008, 0.012), g0.normal(0, 0.03), r, g0.uniform(0, 6), g0.uniform(0.44, 0.56), g0.normal(0, 0.04))); x += r * 1.72
        y += 0.098; row += 1
    for l in (0, 1, 2):
        A = []
        for i, (x, y, z, r, a, L, yw) in enumerate(lay):
            A += xf(split_log(L, r * 1.12, l, 300 + i), RY(yw) @ RZ(a), (x, y, z))
        for s in (-1, 1):
            for z in (-0.17, 0.17):
                A += log((s * 0.86, -0.15, z), (s * 0.90, 0.80, z + 0.01), 0.026, l, 140 + s * 3 + int(z * 10), bend=0.04)
        # chopping block with the axe still in it
        A.append(xf(lathe([(0.20, 0), (0.185, 0.05), (0.175, 0.18), (0.182, 0.31), (0.17, 0.335)], [18, 10, 6][l], 'M_bark_banyan', wob=0.10, seed=4), t=(0.62, 0, 0.66)))
        th = np.linspace(0, TAU, [19, 11, 7][l])[:-1]; A.append(fan(np.stack([0.62 + np.sin(th) * 0.170, 0.334 + 0 * th, 0.66 + np.cos(th) * 0.170], 1), WOOD))
        A += log((0.60, 0.372, 0.655), (0.20, 0.80, 0.86), 0.016, l, 37, bend=0.03, taper=0.95, knob=0.03)
        H = np.array([[-0.030, -0.035, 0.016], [0.02, -0.03, 0.015], [0.085, -0.055, 0.003], [0.085, 0.055, 0.003], [0.02, 0.03, 0.015], [-0.030, 0.035, 0.016]]); R = basis(norm([-0.4, 0.43, 0.2])); hp = H[:, :2]; fr = np.stack([hp[:, 0], hp[:, 1], H[:, 2]], 1); bk = fr * [1, 1, -1]
        hd = Part(np.vstack([fr, bk]), np.vstack([hp, hp]), [[0, 1, 4], [0, 4, 5], [1, 2, 3], [1, 3, 4], [10, 7, 6], [11, 10, 6], [9, 8, 7], [10, 9, 7], [0, 6, 7], [0, 7, 1], [1, 7, 8], [1, 8, 2], [2, 8, 9], [2, 9, 3], [3, 9, 10], [3, 10, 4], [4, 10, 11], [4, 11, 5], [5, 11, 6], [5, 6, 0]], IRON, crease=30)
        A.append(xf(hd, RZ(np.radians(-78)) , (0.605, 0.375, 0.655), 1.25))
        if l == 0:
            for i in range(26):
                c = (0.62 + g0.normal(0, 0.28), 0.008, 0.66 + g0.normal(0, 0.2)); A.append(xf(boxz((g0.uniform(0.02, 0.07), 0.008, 0.018), mat=WOOD, bev=0.002, seed=i), RY(g0.uniform(0, 6)), c))
        p.lod[l] = A
    p.col = [col(1.75, 0.72, 0.5, (0, 0.36, 0)), xf(lathe([(0.19, 0), (0.18, 0.335), (0.01, 0.335)], 8, 'COL'), t=(0.62, 0, 0.66))]
    p.ao = dict(dist=0.35, samples=64)
    return p


def pothi(L, w, h, l, seed=0, cord=True, cover=True, fanout=0.0):
    """Palm-leaf book: folios between boards, a cord through and round. Long axis X, base at y=0."""
    g = rng(seed); A = []; n = [15, 5, 1][l]; y = 0.0
    if cover:
        A.append(xf(boxz((L * 1.03, 0.012, w * 1.08), mat=WOOD, bev=0.004, rings=[5, 2, 2][l], noise=[0.0015, 0, 0][l], seed=seed), t=(0, 0.006, 0))); y = 0.012
    t = (h - 0.024) / n
    for i in range(n):
        o = g.normal(0, 0.003, 2); a = g.normal(0, 0.006) + fanout * (i / n - 0.5)
        b = boxz((L, t * 0.90, w), mat=PALM, bev=0.0008, rings=2, seed=seed + i, ends=l == 0)
        b.U = np.stack([np.clip(b.P[:, 0] / L + 0.5, 0.004, 0.996), np.clip(0.5 - b.P[:, 2] / w, 0.01, 0.99) if True else b.P[:, 0]], 1)
        sd = np.abs(b.P[:, 1]) < t; b2 = b.copy()
        b.P[:, 1] += 0.004 * (b.P[:, 0] / L * 2) ** 2 * (i / n) * (0.3 if cover else 1)
        A.append(xf(b, RY(a), (o[0], y + t * (i + 0.5), o[1])))
    if cover:
        A.append(xf(boxz((L * 1.03, 0.012, w * 1.08), mat=WOOD, bev=0.004, rings=[5, 2, 2][l], noise=[0.0015, 0, 0][l], seed=seed + 50), t=(0, h - 0.006, 0)))
    if cord and l < 2:
        for x0 in (-0.17 * L, 0.17 * L):
            for k in range([4, 1][l]):
                x = x0 + (k - 1.5) * 0.008; e = 0.005; q = np.array([[0, -0.002, w * 0.56], [0, h * 0.5, w * 0.57], [0, h + e, w * 0.53], [0, h + e, 0], [0, h + e, -w * 0.53], [0, h * 0.5, -w * 0.57], [0, -0.002, -w * 0.56]]) + [x, 0, 0] + g.normal(0, 0.001, 3); A.append(tube(q, 0.0032 if l == 0 else 0.010, [5, 3][l], ROPE, unorm=True, vscale=25))
        P = resample([[0.17 * L, h + 0.006, 0], [0.24 * L, h + 0.012, w * 0.3], [0.30 * L, h * 0.6, w * 0.72], [0.36 * L, 0.004, w * 1.0], [0.28 * L, 0.004, w * 1.5]], n=[18, 6][l]); A.append(tube(P, 0.003, [5, 3][l], ROPE, unorm=True, vscale=25))
    return A


def manuscripts():
    p = Piece('manuscripts'); g = rng(45)
    for l in (0, 1, 2):
        A = []
        # low writing table, legs notched into the top
        A.append(xf(boxz((1.16, 0.035, 0.50), mat=WOOD, bev=0.008, rings=[9, 3, 2][l], noise=[0.004, 0.002, 0][l], seed=2, fseg=[4, 1, 1][l]), t=(0, 0.285, 0)))
        for sx in (-1, 1):
            A.append(xf(boxz((0.045, 0.27, 0.42), mat=WOOD, bev=0.008, rings=[5, 2, 2][l], noise=[0.003, 0, 0][l], seed=5 + sx), t=(sx * 0.48, 0.135, 0)))
        A.append(xf(boxz((0.92, 0.05, 0.03), mat=WOOD, bev=0.006, rings=[5, 2, 2][l], noise=[0.003, 0, 0][l], seed=9), t=(0, 0.13, 0)))
        A += xf(pothi(0.46, 0.062, 0.066, l, 1), RY(0.12), (-0.24, 0.303, -0.10)); A += xf(pothi(0.42, 0.058, 0.050, l, 2), RY(-0.16), (-0.27, 0.369, -0.095)); A += xf(pothi(0.44, 0.060, 0.058, l, 3), RY(0.34), (-0.33, 0.303, 0.135))
        # one lies open: folios slipped along the cord
        A += xf(pothi(0.48, 0.060, 0.030, l, 4, cord=False, cover=False), RY(-0.08), (0.27, 0.303, 0.075))
        if l < 2:
            for i in range([5, 3][l]):
                b = boxz((0.48, 0.0016, 0.060), mat=PALM, bev=0.0004, rings=[6, 3][l], seed=i, ends=False); b.U = np.stack([np.clip(b.P[:, 0] / 0.48 + 0.5, 0.004, 0.996), np.clip(0.5 - b.P[:, 2] / 0.060, 0.01, 0.99)], 1); b.P[:, 1] += 0.012 * (b.P[:, 0] / 0.24) ** 2 * (0.4 + 0.2 * i)
                A.append(xf(b, RY(-0.05 + 0.10 * i) , (0.25 + 0.012 * i, 0.3335 + 0.0035 * i, 0.02 - 0.040 * i)))
            # iron stylus, inkpot
            A.append(tube(np.array([[0.40, 0.309, 0.165], [0.47, 0.308, 0.18], [0.57, 0.310, 0.20]]), [0.002, 0.004, 0.0035], [7, 4][l], IRON)); A.append(xf(pot(sc(LOTA, 0.38), l, 3, tk=0.004), t=(0.50, 0.303, -0.14)))
            A += diya((0.10, 0.303, -0.17), l)
        # a bundle still wrapped in its cloth, on the ground by the table
        n, m = [34, 12, 6][l], [21, 9, 5][l]; th = np.linspace(0, TAU, m); z = np.linspace(-1, 1, n); Zz, Th = np.meshgrid(z, th, indexing='ij'); pinch = 1 - 0.62 * smoothstep(0.80, 0.93, np.abs(Zz)) + 0.30 * smoothstep(0.93, 1.0, np.abs(Zz)); se = 1 / np.maximum(np.abs(np.cos(Th)) ** 3 + np.abs(np.sin(Th)) ** 3, 1e-6) ** (1 / 3)
        rr = se * pinch * (1 + 0.05 * np.sin(Th * 6 + Zz * 3) * (np.abs(Zz) > 0.7) + 0.035 * vnoise(np.stack([Zz * 5, np.cos(Th) * 2, np.sin(Th) * 2], -1))); P = np.stack([Zz * 0.33, np.sin(Th) * rr * 0.048 + 0.052, np.cos(Th) * rr * 0.066], -1); P[..., 1] = np.maximum(P[..., 1], 0.004); w_ = sheet(P, mat=CLOTH, crease=180)
        f = np.cross(w_.P[w_.T[:, 1]] - w_.P[w_.T[:, 0]], w_.P[w_.T[:, 2]] - w_.P[w_.T[:, 0]]); w_.T = w_.T if (f * (w_.P[w_.T[:, 0]] * [0, 1, 1] - [0, 0.05, 0])).sum() > 0 else w_.T[:, ::-1]
        A += xf([w_], RY(0.25), (0.42, 0.0, 0.42))
        if l < 2:
            for x in (-0.285, 0.0, 0.285):
                A += xf(lashing((x, 0.052, 0), (1, 0, 0), 0.030 if x else 0.072, l, 3, 0.004, 3), RY(0.25), (0.42, 0.0, 0.42))
        p.lod[l] = A
    p.col = [col(1.16, 0.32, 0.5, (0, 0.16, 0))]; p.empty('socket.01', (0.27, 0.34, 0.05)); p.empty('lamp.01', (0.10, 0.36, -0.17))
    p.ao = dict(dist=0.25, samples=64)
    return p


def water_trough_dry():
    p = Piece('water_trough_dry')
    def f(q):
        nz = 0.012 * vnoise(q * 2.3) + 0.006 * vnoise(q * 7) + 0.0035 * np.abs(np.sin(q[:, 0] * 55 + q[:, 1] * 22 + 2 * vnoise(q * 4)))
        d = sd_box(q, (0, 0.22, 0), (1.05, 0.33, 0.35), 0.05); d = smax(d, -sd_box(q, (0, 0.46, 0), (0.88, 0.30, 0.215), 0.10), 0.05)
        d = smax(d, -(np.hypot(q[:, 1] - 0.55, q[:, 2]) - 0.07 + (q[:, 0] < 0.8) * 5), 0.05)                                                   # spill notch
        cr = np.abs(q[:, 0] + 0.34 + 0.06 * np.sin(q[:, 1] * 13) + 0.05 * vnoise(q * 6)) - 0.010 * smoothstep(-0.1, 0.6, q[:, 1]) - 0.002        # frost and heat split
        d = smax(d, -np.maximum(cr, -q[:, 2] - 0.0), 0.012)
        ch = np.linalg.norm(q - [1.05, 0.56, 0.34], axis=1) - 0.10 + 0.03 * vnoise(q * 11); d = smax(d, -ch, 0.02)
        return d + nz
    for l in (0, 1, 2):
        A = [solid('trough', f, (-1.12, -0.15, -0.42), (1.12, 0.60, 0.42), 0.0155, [8000, 2400, 450][l], STONE)]
        n, m = [58, 20, 6][l], [18, 8, 3][l]; X, Z = np.meshgrid(np.linspace(-0.87, 0.87, n), np.linspace(-0.20, 0.20, m)); q = np.stack([X * 7, Z * 7], -1); pl = plates(q); Y = 0.235 + (0.020 * pl if l < 2 else 0.015) + 0.02 * vnoise(np.stack([X * 2, Z * 2], -1)) + 0.05 * (Z / 0.2) ** 2
        A.append(sheet(np.stack([X, Y, Z], -1), mat=CRACK, flip=True, crease=60))
        if l < 2:
            A += stones([(-1.0, 0.03, 0.42), (0.86, 0.03, 0.44), (0.3, 0.02, -0.42), (-0.5, 0.02, 0.46)], [0.09, 0.07, 0.08, 0.05], 'M_sandstone_buff', l, 3)
            A.append(xf(pot(sc(BOWL, 0.75), l, 8), euler(0.5, 0, 0.3), (0.45, 0.27, 0.02)))
        p.lod[l] = A
    p.col = [col(2.1, 0.56, 0.12, (0, 0.27, 0.29)), col(2.1, 0.56, 0.12, (0, 0.27, -0.29)), col(0.16, 0.56, 0.5, (0.97, 0.27, 0)), col(0.16, 0.56, 0.5, (-0.97, 0.27, 0)), col(1.8, 0.25, 0.5, (0, 0.12, 0))]
    p.ao = dict(dist=0.4, samples=64)
    return p


def plates(q):
    """Cracked-mud cells, 1 on curled plates, 0 in the cracks."""
    g = rng(3); c = np.floor(q).astype(int); d1 = np.full(q.shape[:-1], 9.0); d2 = d1.copy()
    for i in range(-1, 2):
        for j in range(-1, 2):
            k = c + [i, j]; h = np.sin(k[..., 0] * 127.1 + k[..., 1] * 311.7) * 43758.5; h2 = np.sin(k[..., 0] * 269.5 + k[..., 1] * 183.3) * 43758.5; p = k + np.stack([h - np.floor(h), h2 - np.floor(h2)], -1); d = np.linalg.norm(q - p, axis=-1)
            m = d < d1; d2 = np.where(m, d1, np.minimum(d2, d)); d1 = np.where(m, d, d1)
    return smoothstep(0.03, 0.16, d2 - d1) * (0.6 + 0.5 * np.clip(d1, 0, 0.8))


def bone_stand():
    """The cradle: a brick-and-stone foot, two forked uprights carved to receive the haft, ash heaped where he burned."""
    p = Piece('bone_stand'); g = rng(55); H = 1.02
    def base(q):
        nz = 0.008 * vnoise(q * 3) + 0.004 * vnoise(q * 9); r8 = np.maximum(np.abs(q[:, 0]) * 0.62, np.abs(q[:, 2])) ; a = sd_box(q, (0, 0.03, 0), (0.78, 0.13, 0.50), 0.03); b = sd_box(q, (0, 0.20, 0), (0.62, 0.075, 0.36), 0.025); lot = 0.014 * np.abs(np.cos(q[:, 0] * 26)) * (np.abs(q[:, 1] - 0.20) < 0.045) * (np.abs(q[:, 2]) > 0.30)
        return sdf.smin(a, b, 0.012) + nz + lot
    for l in (0, 1, 2):
        A = [solid('bstand', base, (-0.85, -0.12, -0.56), (0.85, 0.30, 0.56), 0.0125, [7000, 1800, 350][l], STONE)]
        for s in (-1, 1):
            x = s * 0.30
            pr = resample(np.c_[np.array([(0.052, 0), (0.060, 0.03), (0.044, 0.06), (0.040, 0.12), (0.054, 0.17), (0.058, 0.20), (0.040, 0.24), (0.034, 0.36), (0.040, 0.46), (0.050, 0.50), (0.036, 0.535), (0.034, 0.58)]), np.zeros(12)], n=[36, 12, 4][l])[:, :2]
            A.append(xf(lathe(pr, [16, 8, 5][l], WOOD), t=(x, 0.27, 0)))
            for sz in (-1, 1):           # fork arms end in a curled bud
                q = resample([[x, 0.80, 0], [x, 0.90, sz * 0.055], [x, 0.99, sz * 0.085], [x, 1.085, sz * 0.078], [x, 1.125, sz * 0.115]], n=[16, 7, 3][l]); n = len(q); A.append(tube(q, np.interp(np.linspace(0, 1, n), [0, 0.3, 0.8, 1], [0.032, 0.024, 0.018, 0.014]), [10, 6, 4][l], WOOD))
                if l < 2:
                    A.append(blob((x, 1.128, sz * 0.12), 0.022, WOOD, sub=[2, 1][l], amp=0.03))
            if l < 2:
                A += wrap_cloth((x, 0.90 - 0.13, 0), (0, 1, 0), 0.036, 0.075, l, 5 + s, tail=0.32)
        A += log((-0.30, 0.50, 0), (0.30, 0.50, 0), 0.017, l, 7, bend=0.004, taper=1)
        # cotton sling on which the bone rests
        n, m = [22, 9, 4][l], [9, 5, 3][l]; X, V = np.meshgrid(np.linspace(-0.36, 0.36, n), np.linspace(-1, 1, m)); Y = H - 0.038 - 0.030 * np.cos(X / 0.36 * np.pi / 2) * (np.abs(X) < 0.30) + 0.055 * V ** 2 + 0.006 * vnoise(np.stack([X * 20, V * 2], -1)); Y -= 0.10 * np.maximum(np.abs(X) - 0.30, 0) * 8 * 0.4; A += sheet(np.stack([X, Y, V * 0.062], -1), mat=CLOTH, flip=True, double=True, crease=180)
        # ash
        n = [28, 11, 5][l]; r = np.linspace(0, 1, n // 2 + 1); th = np.linspace(0, TAU, n + 1); R_, T_ = np.meshgrid(r, th, indexing='ij'); X, Z = np.cos(T_) * R_ * 0.50, np.sin(T_) * R_ * 0.29; Y = 0.262 + 0.075 * (1 - R_ ** 1.6) + 0.018 * fbm(np.stack([X * 8, Z * 8], -1), 3) * (1 - R_); Y[:, -1] = Y[:, 0]; a = sheet(np.stack([X, Y, Z], -1), mat=ASH, crease=80)
        if np.cross(a.P[a.T[:, 1]] - a.P[a.T[:, 0]], a.P[a.T[:, 2]] - a.P[a.T[:, 0]])[:, 1].sum() < 0:
            a.T = a.T[:, ::-1]
        A.append(a)
        if l < 2:
            for i in range([18, 5][l]):
                a, r = g.uniform(0, TAU), np.sqrt(g.random()) * 0.8; A.append(blob((np.cos(a) * r * 0.45, 0.30 - 0.02 * r, np.sin(a) * r * 0.25), g.uniform(0.008, 0.022), CHAR, sub=1, amp=0.3, seed=i, flat=0.4))
            for sx in (-1, 1):
                A += diya((sx * 0.68, 0.158, 0.40), l) + diya((sx * 0.68, 0.158, -0.40), l)
            k = [26, 14][l]; a = g.uniform(0, TAU, k); A.append(petals(np.stack([np.cos(a) * g.uniform(0.35, 0.70, k), np.where(np.abs(np.cos(a)) < 0.6, 0.280, 0.275), np.sin(a) * g.uniform(0.2, 0.33, k)], 1), g))
        p.lod[l] = A
    p.col = [col(1.56, 0.16, 1.0, (0, 0.08, 0)), col(1.24, 0.12, 0.72, (0, 0.215, 0)), col(0.10, 0.85, 0.24, (-0.30, 0.70, 0)), col(0.10, 0.85, 0.24, (0.30, 0.70, 0))]
    p.empty('socket.01', (0, H, 0), (0, 0, -0.70710678, 0.70710678)); p.empty('fx.01', (0, 0.36, 0)); p.empty('fx.02', (0, H, 0)); p.empty('lamp.01', (0, 1.4, 0.3))
    for i, (sx, sz) in enumerate(((-1, 1), (1, 1), (-1, -1), (1, -1))):
        p.empty(f'lamp.{i + 2:02d}', (sx * 0.68, 0.195, sz * 0.40 + 0.03))
    p.ao = dict(dist=0.35, samples=72)
    return p


def petals(B, g):
    n = len(B); D = norm(np.stack([g.normal(0, 1, n), 0 * B[:, 0] + 0.05, g.normal(0, 1, n)], 1)); s = norm(np.cross(D, [0, 1, 0])); w = g.uniform(0.010, 0.016, n)[:, None]; L = w * 2.0
    P = np.stack([B, B + D * L * 0.55 - s * w + [0, 0.004, 0], B + D * L * 0.55 + s * w + [0, 0.004, 0], B + D * L + [0, 0.002, 0]], 1).reshape(-1, 3); T = ((np.arange(n) * 4)[:, None, None] + np.array([[0, 2, 1], [1, 2, 3]])[None]).reshape(-1, 3)
    a = Part(P, P[:, [0, 2]] * 3, T, 'leaf_dry', crease=180); f = np.cross(a.P[a.T[:, 1]] - a.P[a.T[:, 0]], a.P[a.T[:, 2]] - a.P[a.T[:, 0]]); a.T = np.where((f[:, 1] < 0)[:, None], a.T[:, ::-1], a.T); return a


# ------------------------------------------------------------------ bells
def bell_mesh(R, l, mat=BRONZE, seed=0):
    """Temple bell hung by a lotus loop. Origin at the top of the loop, mouth at -1.5R or so."""
    h = R * 1.55; o = [(R * 1.02, 0), (R * 1.0, 0.035 * h), (R * 0.93, 0.07 * h), (R * 0.90, 0.10 * h), (R * 0.915, 0.12 * h), (R * 0.83, 0.20 * h), (R * 0.70, 0.42 * h), (R * 0.655, 0.60 * h), (R * 0.67, 0.625 * h), (R * 0.665, 0.655 * h), (R * 0.63, 0.67 * h), (R * 0.58, 0.79 * h), (R * 0.44, 0.92 * h), (R * 0.22, 0.99 * h), (R * 0.16, 1.02 * h), (R * 0.19, 1.05 * h), (R * 0.10, 1.09 * h)]
    q = resample(np.c_[np.array(o), np.zeros(len(o))], n=44)[:, :2] if l == 0 else np.array(o)[[0, 3, 5, 7, 10, 13, 16]] if l == 1 else np.array(o)[[0, 5, 11, 16]]
    i = np.array([(R * 0.55, 0.82 * h), (R * 0.60, 0.55 * h), (R * 0.74, 0.2 * h), (R * 0.90, 0.02 * h), (R * 0.96, -0.004 * h)]); s = [28, 14, 7][l]
    y0 = -h * 1.09 - R * 0.42; b = lathe(np.vstack([i, q]) if l < 2 else q, s, mat); b.P[:, 1] += y0
    th = np.linspace(0, TAU, [21, 9, 5][l]); lp = tube(np.stack([np.cos(th) * R * 0.17, -R * 0.22 + np.sin(th) * R * 0.21, 0 * th], 1), R * 0.045, [8, 5, 3][l], mat, cap=(False, False)); out = [b, lp]
    if l < 2:
        out.append(tube(np.array([[0, y0 + 0.8 * h, 0], [0.004, y0 + 0.4 * h, 0.003], [0.0, y0 + 0.04 * h, 0]]), R * 0.035, [6, 4][l], IRON)); out.append(blob((0, y0 + 0.02 * h, 0), R * 0.15, IRON, sub=[2, 1][l], amp=0.04, squash=(1, 1.25, 1)))
    return out, -y0


def swing(name, Lr, R, l_seed):
    """Rope and bell as one rigid pendulum about its own origin."""
    s = Piece(name); g = rng(l_seed)
    for l in (0, 1, 2):
        b, dep = bell_mesh(R, l, seed=l_seed); n = [max(5, int(Lr / 0.07)), 4, 2][l]
        y = np.linspace(0.0, -Lr, n); P = np.stack([wander(n, 0.0015, 3, g) if l == 0 else 0 * y, y, 0 * y], 1); P[-1, 0] = 0; A = [rope(P, 0.0105, max(l, 0)) if l == 0 else tube(P, 0.0105, [7, 4, 3][l], ROPE, unorm=True, vscale=11)]
        if l < 2:
            A += lashing((0, -Lr + 0.055, 0), (0, 1, 0), 0.012, l, 5, 0.0055, 3); th = np.linspace(0, TAU, [15, 7][l]); A.append(tube(np.stack([0 * th, -Lr - R * 0.03 + np.cos(th) * R * 0.10 + 0.0, np.sin(th) * R * 0.09], 1), 0.0085, [6, 3][l], ROPE, cap=(False, False), unorm=True, vscale=11))
        A += xf(b, t=(0, -Lr, 0)); s.lod[l] = A
        if l < 2:
            A += wrap_cloth((0, -Lr + 0.13, 0), (0, 1, 0), 0.011, 0.045, l, l_seed, tail=0.22 + R)
    s.col = [xf(lathe([(R, -Lr - dep), (R * 0.8, -Lr - dep * 0.6), (R * 0.3, -Lr - R * 0.2)], 7, 'COL'), None)]
    s.extras = dict(swing=True, length=round(float(Lr + dep * 0.6), 3), radius=R, mouth=round(float(-Lr - dep), 3)); s.empty('socket.01', (0, -Lr - dep * 0.55, 0)); s.ao = dict(dist=0.25, samples=64, ground=False)
    return s


BELLS = [(-1.05, 0.62, 0.115), (-0.52, 0.38, 0.088), (0.02, 0.70, 0.165), (0.56, 0.34, 0.075), (1.06, 0.56, 0.125)]


def bell_tree_frame():
    p = Piece('bell_tree_frame'); H = 2.72
    for l in (0, 1, 2):
        A = []
        for s in (-1, 1):
            for z in (-1, 1):
                A += log((s * 1.62, -0.25, z * 0.62), (s * 1.44, H + 0.16, -z * 0.045), 0.055, l, 150 + s * 3 + z, bend=0.02, taper=0.8)
            A.append(bamboo((s * 1.60, 0.62, -0.50), (s * 1.60, 0.62, 0.50), 0.025, l, 3 + s))
            if l < 2:
                A += lashing((s * 1.455, H + 0.0, 0), (0, 1, 0), 0.085, l, 6, 0.0085, 4, cross=(1, 0, 0)); A += lashing((s * 1.60, 0.62, 0.45), (0, 1, 0), 0.055, l, 3, 0.007, 5, cross=(0, 0, 1)); A += lashing((s * 1.60, 0.62, -0.45), (0, 1, 0), 0.055, l, 3, 0.007, 6, cross=(0, 0, 1))
                A += stones([(s * 1.62, 0.03, z * 0.66) for z in (-1, 1)], [0.15, 0.13], STONE, l, 60 + s)
        A += log((-1.86, H, 0), (1.88, H + 0.02, 0), 0.062, l, 160, bend=0.012, taper=0.92)
        if l < 2:
            for i, (x, L, R) in enumerate(BELLS):
                A += lashing((x, H + 0.005, 0), (1, 0, 0), 0.063, l, 4, 0.0095, i)
            xx = np.linspace(-1.5, 1.5, [40, 14][l]); A.append(rope(np.stack([xx, H - 0.13 - 0.10 * np.abs(np.sin((xx + 1.5) * np.pi * 1.0)) , 0 * xx + 0.075], 1), 0.006, l)); g = rng(3); k = [44, 20][l]; xi = np.linspace(-1.45, 1.45, k); yi = H - 0.13 - 0.10 * np.abs(np.sin((xi + 1.5) * np.pi)); A += leafstrip_(np.stack([xi, yi, 0 * xi + 0.075], 1), g, l)
            A += wrap_cloth((-1.50, 2.05, 0.16), (0.08, 1, -0.24), 0.052, 0.11, l, 4, tail=0.55)
        p.lod[l] = A
    p.col = [col(0.16, 2.8, 0.7, (s * 1.53, 1.4, 0)) for s in (-1, 1)] + [col(3.7, 0.14, 0.14, (0, H, 0))]
    for i, (x, L, R) in enumerate(BELLS):
        p.kid(swing(f'swing.{i + 1:02d}', L, R, 70 + i), (x, H - 0.068, 0))
    p.ao = dict(dist=0.6, samples=48)
    return p


def leafstrip_(B, g, l):
    from huts import leafstrip
    n = len(B); return leafstrip(B, norm(np.stack([g.normal(0, 0.25, n), -1 + 0 * B[:, 0], g.normal(0, 0.25, n)], 1)), g.uniform(0.11, 0.18, n), 0.018, g, l)


def bell_hang(name, L, R, seed):
    return swing(name, L, R, seed)
