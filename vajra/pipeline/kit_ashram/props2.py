"""Larger wreckage: the silted well, the stranded river boat, the ox-cart, the deer that did not reach water."""
from props import *


# ------------------------------------------------------------------ well
def well():
    p = Piece('well'); Ri, Ro, H = 0.78, 1.12, 0.80
    for l in (0, 1, 2):
        g = rng(65); A = []
        def block(a0, a1, y0, y1, r0, r1, sd):
            """one wedge-cut stone of the kerb, rounded by ropes and hands"""
            n = [5, 3, 2][l]; m = [4, 3, 2][l]; th = np.linspace(a0, a1, n); b = [0.016, 0.02, 0][l]
            sec = np.array([(r0 + b, y0), (r0, y0 + b), (r0, y1 - b), (r0 + b, y1), (r1 - b, y1), (r1, y1 - b), (r1, y0 + b), (r1 - b, y0)]) if l < 2 else np.array([(r0, y0), (r0, y1), (r1, y1), (r1, y0)])
            sec = np.vstack([sec, sec[:1]]); T_ = np.concatenate([[th[0]], th, [th[-1]]]) if l < 2 else th; S = np.repeat(sec[None], len(T_), 0).copy()
            if l < 2:
                c = sec[:-1].mean(0); S[0] = c + (S[0] - c) * 0.88; S[-1] = c + (S[-1] - c) * 0.88; T_[1] += b / r1 * 0.9; T_[-2] -= b / r1 * 0.9
            r, y = S[..., 0], S[..., 1]; P = np.stack([np.sin(T_)[:, None] * r, y, np.cos(T_)[:, None] * r], -1)
            d = norm(P - P.reshape(-1, 3).mean(0)); P = P + d * (0.013 * vnoise(P * 7 + sd) + 0.007 * vnoise(P * 19 + sd))[..., None] * (l < 2)
            per = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(sec, axis=0), axis=1))]); o = rng(sd).uniform(0, 4, 2)
            s = sheet(P, np.stack([np.repeat(per[None], len(T_), 0), np.repeat((T_ * (r0 + r1) / 2)[:, None], len(sec), 1)], -1) + o, STONE, crease=70); f = np.cross(s.P[s.T[:, 1]] - s.P[s.T[:, 0]], s.P[s.T[:, 2]] - s.P[s.T[:, 0]])
            if (f * (s.P[s.T].mean(1) - P.reshape(-1, 3).mean(0))).sum() < 0:
                s.T = s.T[:, ::-1]
            out = [s]
            if l < 2:
                for e, fl in ((0, 1), (-1, 0)):
                    q = fan(P[e, :-1], STONE, crease=70); f = np.cross(q.P[q.T[:, 1]] - q.P[q.T[:, 0]], q.P[q.T[:, 2]] - q.P[q.T[:, 0]]).sum(0)
                    if np.dot(f, P[e].mean(0) - P.reshape(-1, 3).mean(0)) < 0:
                        q.T = q.T[:, ::-1]
                    out.append(q)
            return out
        n = 13
        for c, (y0, y1) in enumerate(((-0.12, 0.22), (0.225, 0.49), (0.495, H))):
            for i in range(n if l < 2 else 8):
                nn = n if l < 2 else 8; w = TAU / nn; a = i * w + c * w * 0.5 + g.normal(0, 0.012) * (l < 2)
                j = g.normal(0, 0.012); top = y1 + g.uniform(-0.010, 0.006)
                if l < 2 and c == 2 and i == 4:                   # one kerb stone has fallen outwards
                    A += xf(block(-w / 2, w / 2, 0, 0.30, Ri, Ro, 77), euler(np.radians(-68), 1.93, 0.0), (1.62, 0.55, -0.62)); continue
                A += block(a + 0.004, a + w - 0.004, y0, top, Ri + j, Ro + j + (0.03 if c == 2 else 0), i * 3 + c)
        # paved apron
        nn = [17, 17, 9][l]
        for i in range(nn):
            w = TAU / nn; A += xf(block(i * w + 0.008, (i + 1) * w - 0.008, -0.10, 0.045 + g.normal(0, 0.010), Ro + 0.05, 1.72 + g.uniform(-0.08, 0.05), 200 + i), euler(g.normal(0, 0.012), 0, g.normal(0, 0.012)))
        # silt: twelve years of dust, cracked, with the last bucket mark in it
        n = [40, 16, 7][l]; X, Z = np.meshgrid(np.linspace(-0.82, 0.82, n), np.linspace(-0.82, 0.82, n)); r = np.hypot(X, Z); Y = 0.10 + 0.05 * (r / 0.8) ** 2 + 0.028 * plates(np.stack([X, Z], -1) * 5.5) + 0.02 * vnoise(np.stack([X * 2, Z * 2], -1)); A.append(sheet(np.stack([X, Y, Z], -1), mat=CRACK, flip=True, crease=60))
        # posts, beam, pulley
        for s in (-1, 1):
            A += log((s * 1.36, -0.2, 0), (s * 1.24, 2.16, 0), 0.068, l, 170 + s, fork=0.17 if l < 2 else 0, bend=0.035)
            if l < 2:
                A += lashing((s * 1.235, 2.24, 0), (0, 1, 0), 0.078, l, 5, 0.008, 7, cross=(1, 0, 0)); A += stones([(s * 1.42, 0.06, 0.16), (s * 1.44, 0.05, -0.15)], [0.12, 0.10], 'M_sandstone_buff', l, 8)
        A += log((-1.60, 2.29, 0), (1.62, 2.27, 0), 0.056, l, 173, bend=0.012, taper=0.95)
        # grooved wooden sheave on an iron pin, slung from the beam
        c = np.array([0.0, 1.93, 0.0]); R = 0.185
        q = np.array([(0.022, -0.045), (0.045, -0.045), (0.05, -0.030), (0.12, -0.022), (R - 0.02, -0.024), (R, -0.036), (R + 0.004, -0.030), (R - 0.028, -0.006), (R - 0.028, 0.006), (R + 0.004, 0.030), (R, 0.036), (R - 0.02, 0.024), (0.12, 0.022), (0.05, 0.030), (0.045, 0.045), (0.022, 0.045)])
        if l == 2: q = q[[0, 5, 10, 15]]
        A.append(xf(lathe(q, [30, 14, 7][l], WOOD, crease=40), RZ(-np.pi / 2), c)); A.append(tube(np.array([c - [0.12, 0, 0], c, c + [0.12, 0, 0]]), 0.013, [8, 5, 3][l], IRON))
        for s in (-1, 1):
            A.append(xf(boxz((0.028, 0.50, 0.07), mat=WOOD, bev=0.006, rings=[5, 3, 2][l], noise=[0.003, 0, 0][l], seed=s + 3), t=(s * 0.075, 2.07, 0)))
        if l < 2:
            for s in (-1, 1): A += lashing((s * 0.075, 2.285, 0), (1, 0, 0), 0.060, l, 3, 0.008, 4)
        # rope over the sheave, tied off on the post; a leather bucket on the kerb
        a = np.linspace(np.pi, 0, [13, 6, 3][l]); arc = np.stack([0 * a, c[1] + np.sin(a) * (R - 0.018), np.cos(a) * (R - 0.018)], 1)
        pr = [[0, 1.35, -0.175], [0.02, 0.98, -0.30], [0.05, 0.86, -0.72], [0.06, 0.845, -0.95]]; A.append(rope(np.vstack([pr[::-1], arc, [[0.0, 1.50, 0.175], [0.01, 0.75, 0.172], [0.0, 0.34, 0.165]]]), 0.0135, l, step=0.05))
        if l < 2:
            A += lashing((0.0, 0.40, 0.165), (0, 1, 0), 0.014, l, 5, 0.007, 5)
            th = np.linspace(0, TAU * 2.6, [70, 24][l]); A.append(rope(np.stack([1.24 + 0.0 * th + np.cos(th) * (0.10 + th * 0.004), 0.075 + th * 0.003, 0.62 + np.sin(th) * (0.12 + th * 0.004)], 1), 0.0125, l))
        b = pot([(0.02, 0), (0.09, 0.01), (0.135, 0.07), (0.142, 0.16), (0.125, 0.235), (0.136, 0.25)], l, 5, mat='M_leather', tk=0.006, wob=0.07, inner=0.8); A.append(xf(b, euler(0.0, 0.4, 0.06), (0.10, H + 0.003, -0.95)))
        th = np.linspace(0, np.pi, [13, 6, 3][l]); A.append(xf(tube(np.stack([np.cos(th) * 0.132, 0.24 + np.sin(th) * 0.13, 0 * th], 1), 0.006, [6, 4, 3][l], WOOD), euler(0, 0.4, 0.06), (0.10, H + 0.003, -0.95)))
        A.append(xf(pot(sc(MATKA, 0.85), l, 9, wob=0.03), t=(-1.45, 0.045, 0.62)))
        p.lod[l] = A
    p.col = [lathe([(1.13, 0), (1.15, H), (0.78, H), (0.78, 0.12), (0.01, 0.12)], 14, 'COL'), lathe([(1.80, 0.0), (1.70, 0.05), (1.12, 0.05)], 14, 'COL')] + [col(0.15, 2.3, 0.15, (s * 1.30, 1.15, 0)) for s in (-1, 1)] + [col(3.2, 0.12, 0.12, (0, 2.28, 0))]
    p.empty('socket.01', (0, 1.55, 0.175)); p.empty('fx.01', (0, 0.3, 0)); p.empty('lamp.01', (-0.95, H + 0.03, 0.0))
    p.ao = dict(dist=0.8, samples=64)
    return p


# ------------------------------------------------------------------ boat
def boat_wreck():
    """Sewn-plank river boat, 11 m, lying over on its port bilge in the dead bed."""
    p = Piece('boat_wreck'); L, B, D = 10.6, 1.42, 1.18
    def hull(t, s):
        """t -1..1 along (bow +1 at +Z), s 0 keel .. 1 gunwale, returns half-breadth x, height y, z"""
        t, s = np.broadcast_arrays(np.asarray(t, float), np.asarray(s, float))
        f = np.clip(1 - np.abs(t) ** 2.5, 0, 1); f = f ** 0.70
        sheer = 0.92 * np.abs(t) ** 2.6 * (1 + 0.20 * (t > 0)); rk = 0.40 * np.abs(t) ** 4.0
        full = np.sin(np.clip(s, 0, 1) * np.pi / 2) ** (0.62 + 0.7 * np.abs(t) ** 2)
        x = B * f * full * (0.94 + 0.10 * s) + 0.035; y = rk + s * (D + sheer - rk); y = np.where(s < 0.35, rk + (D + sheer - rk) * 0.35 * (np.clip(s, 0, 1) / 0.35) ** 1.55, y)
        z = t * (L / 2) * (0.90 + 0.10 * s)
        return x, y, z
    ns = 8
    g0 = rng(75)
    gone = {}
    for side in (-1, 1):
        for k in range(ns):
            gone[(side, k)] = []
    # storm and salvage: broken runs of strakes (t0, t1)
    gone[(1, 6)] = [(-0.52, 0.10)]; gone[(1, 7)] = [(-0.60, -0.02)]; gone[(1, 5)] = [(-0.35, -0.08)]; gone[(-1, 4)] = [(0.25, 0.52)]; gone[(-1, 5)] = [(0.30, 0.46)]; gone[(1, 3)] = [(0.42, 0.60)]; gone[(-1, 7)] = [(-0.88, -0.55)]
    roll, yaw_, sink = np.radians(17), np.radians(0), 0.40
    R = RZ(roll) @ RX(np.radians(-2.2)); t0 = np.array([0.32, -sink, 0])
    for l in (0, 1, 2):
        A = []; g = rng(76)
        for side in (-1, 1):
            for k in range(ns if l < 2 else 3):
                s0, s1 = (k / ns, (k + 1) / ns) if l < 2 else (k / 3, (k + 1) / 3)
                runs = [(-0.985, 0.985)]
                if l < 2:
                    for (a, b) in gone[(side, k)]:
                        runs = [r for q in runs for r in ([(q[0], a), (b, q[1])] if q[0] < a and b < q[1] else [q])]
                    for q in list(runs):                    # butt joints between boards
                        if q[1] - q[0] > 1.1:
                            j = (q[0] + q[1]) / 2 + g.uniform(-0.25, 0.25); runs.remove(q); runs += [(q[0], j - 0.0015), (j + 0.0015, q[1])]
                for (a, b) in runs:
                    n = max(3, int((b - a) * [24, 9, 5][l])); t = np.linspace(a, b, n); gap = [0.012, 0.010, 0][l]
                    e0, e1 = s0 + gap / D * 0.5, s1 - gap / D * 0.5
                    sp = 0.05 * vnoise(np.array([k * 3.3 + side, a * 5.0])) if l == 0 else 0
                    dr = 0.0
                    rows = [(e0, 0), (e0 + 0.006, 1), ((e0 + e1) / 2, 1), (e1 - 0.006, 1), (e1, 0)] if l == 0 else [(e0, 1), (e1, 1)]
                    P = []
                    for (s, o) in rows:
                        x, y, z = hull(t, np.full(n, s)); P.append(np.stack([x, y, z], 1))
                    P = np.array(P); T_ = norm(np.gradient(P, axis=1)); U_ = norm(np.gradient(P, axis=0)); N = norm(np.cross(T_, U_)); N = N * np.sign(N[..., :1] + 1e-9)
                    end = np.minimum(np.abs(t - a), np.abs(t - b)) * L / 2; spr = 0.0
                    if l == 0 and (b - a) < 0.9:
                        spr = 0.10 * np.exp(-np.abs(t - (b if side * g.normal() > 0 else a)) * L / 2 / 0.7) * g.uniform(0.2, 1.2)      # sprung ends
                    th = 0.034; wv = 0.006 * vnoise(np.stack([t * 14 + k * 5 + side * 3, t * 0], -1)); cup = np.array([0, 0.0, -0.004, 0.0, 0])[:, None] if l == 0 else 0
                    of = np.array([o for _, o in rows])[:, None] * th * 0.5; Po = P + N * (of + wv + spr + cup)[..., None]; Pi = P - N * (th * 0.5 - wv - spr)[..., None]
                    if l == 0:                         # broken ends are splintered
                        j = 0.05 * vnoise(np.stack([np.arange(5) * 1.7 + k, np.arange(5) * 0 + side], -1))
                        for e in (0, -1):
                            if abs(t[e]) < 0.9:
                                Po[:, e, 2] += j; Pi[:, e, 2] += j * 0.8
                    ring = np.concatenate([Po, Pi[::-1], Po[:1]]) if l < 2 else P; per = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(ring[:, n // 2], axis=0), axis=1))]); uv = np.stack([np.repeat(per[:, None], n, 1), np.repeat((t * L / 2)[None], len(ring), 0)], -1) + g.uniform(0, 6, 2)
                    ring = ring * [side, 1, 1]
                    s_ = sheet(ring, uv, WOOD, crease=50); f = np.cross(s_.P[s_.T[:, 1]] - s_.P[s_.T[:, 0]], s_.P[s_.T[:, 2]] - s_.P[s_.T[:, 0]]); cc = ring.mean(0)
                    if l < 2:
                        if (f * (s_.P[s_.T[:, 0]] - cc[s_.T[:, 0] % n])).sum() < 0: s_.T = s_.T[:, ::-1]
                        A.append(s_); A += [fan(ring[:-1, 0], WOOD, flip=side > 0, crease=40), fan(ring[:-1, -1], WOOD, flip=side < 0, crease=40)]
                    else:
                        b_ = s_.copy(); b_.T = b_.T[:, ::-1]; A += [s_, b_]
                    if l == 0 and k > 0:               # coir stitching along the seam
                        ts = np.arange(a + 0.02, b - 0.02, 0.026); x, y, z = hull(ts, np.full(len(ts), s0)); c = np.stack([x, y, z], 1); c2 = np.stack(hull(ts, np.full(len(ts), s0 + 0.03)), 1); up = norm(c2 - c); nn = norm(np.cross(norm(np.stack(hull(ts + 0.01, np.full(len(ts), s0)), 1) - c), up)); nn *= np.sign(nn[:, :1])
                        h = 0.030; w = 0.0045
                        for sg in (1, -1):
                            q = c + nn * 0.0195; lean = np.array([0, 0, 0.012 * sg]); a_, b_ = q - up * h - lean, q + up * h + lean; tw = np.array([0, 0, w]); m = q + nn * 0.005
                            V = np.stack([a_ - tw, a_ + tw, m - tw + nn * 0.002, m + tw + nn * 0.002, b_ - tw, b_ + tw], 1) * [side, 1, 1]; T = ((np.arange(len(ts)) * 6)[:, None, None] + np.array([[0, 1, 3], [0, 3, 2], [2, 3, 5], [2, 5, 4]])[None]).reshape(-1, 3); q_ = Part(V.reshape(-1, 3), np.tile(np.array([[0, 0], [1, 0], [0, .5], [1, .5], [0, 1], [1, 1.0]]), (len(ts), 1)), T, ROPE, crease=180)
                            f = np.cross(q_.P[q_.T[:, 1]] - q_.P[q_.T[:, 0]], q_.P[q_.T[:, 2]] - q_.P[q_.T[:, 0]])
                            if (f[:, 0] * side).sum() < 0: q_.T = q_.T[:, ::-1]
                            A.append(q_)
        # ribs, floors, stringers, thwarts, gunwales, stem and stern posts
        for i, t in enumerate(np.linspace(-0.80, 0.80, [15, 15, 7][l])):
            br = (i in (3, 9)) and l < 2
            for side in (-1, 1):
                s = np.linspace(0.02, 1.04 if not (br and side > 0) else 0.52, [11, 5, 3][l]); x, y, z = hull(np.full(len(s), t), s); q = np.stack([side * np.maximum(x - 0.055, 0.0), y + 0.05 * (1 - s), z], 1); A.append(tube(q, [0.034, 0.034, 0.045][l] * (1 - 0.25 * s), [6, 4, 3][l], WOOD, prof=np.array([1.0, 0.9, 1.0, 0.9, 1.0, 0.9, 1.0]) if l == 0 else None, voff=i))
        for side in (-1, 1):
            t = np.linspace(-0.97, 0.97 if side < 0 else 0.97, [44, 14, 5][l]); keep = [(-0.97, 0.97)] if side < 0 or l == 2 else [(-0.97, -0.62), (0.0, 0.97)]
            for a, b in keep:
                t = np.linspace(a, b, max(3, int((b - a) * [22, 8, 3][l]))); x, y, z = hull(t, np.ones(len(t))); A.append(tube(np.stack([side * (x + 0.012), y + 0.012, z], 1), 0.040, [7, 5, 3][l], WOOD))
            if l < 2:
                t = np.linspace(-0.82, 0.82, [30, 9][l]); x, y, z = hull(t, np.full(len(t), 0.66)); A.append(tube(np.stack([side * (x - 0.085), y, z], 1), 0.024, [6, 4][l], WOOD))
        for sg in (-1, 1):
            s = np.linspace(0, 1.0, [12, 6, 3][l]); x, y, z = hull(np.full(len(s), sg * 0.985), s); q = np.stack([0 * s, y, z], 1); q = np.vstack([q, q[-1] + [0, 0.26, 0.05 * sg], q[-1] + [0, 0.42, -0.10 * sg]]) if sg > 0 else np.vstack([q, q[-1] + [0, 0.14, 0]]); A.append(tube(q, np.interp(np.linspace(0, 1, len(q)), [0, 0.8, 1], [0.075, 0.068, 0.045]), [9, 6, 4][l], WOOD, round_cap=[2, 0, 0][l]))
        t = np.linspace(-0.985, 0.985, [30, 10, 4][l]); x, y, z = hull(t, 0 * t); A.append(tube(np.stack([0 * t, y - 0.03, z], 1), 0.065, [8, 5, 4][l], WOOD))
        for i, (t, dy, tilt) in enumerate(((-0.52, 0, 0), (-0.08, -0.05, 0.10), (0.44, 0, 0))):
            x, y, z = hull(t, 0.80); W = 2 * x - 0.06; A.append(xf(boxz((W, 0.045, 0.24), mat=WOOD, bev=0.01, rings=[9, 3, 2][l], noise=[0.006, 0, 0][l], seed=i), RZ(tilt), (0, y + dy, z)))
        # loose boards lying inside, a steering oar against the gunwale
        if l < 2:
            for i in range([7, 3][l]):
                A.append(xf(boxz((0.17, 0.03, g.uniform(1.2, 2.3)), mat=WOOD, bev=0.006, rings=[7, 3][l], noise=0.005, seed=20 + i), euler(g.normal(0, 0.04), g.normal(0, 0.25), g.normal(-0.15, 0.1)), (g.uniform(-0.45, 0.15), 0.26 + 0.03 * i, g.uniform(-2.6, 2.6))))
        A = xf(A, R, t0)
        o0, o1 = np.array([1.75, 0.02, -2.9]), np.array([1.02, 1.36, 0.4])
        A += log(o0, o1 + (o1 - o0) * 0.25, 0.028, l, 44, bend=0.012); d = norm(o0 - o1); A.append(xf(boxz((0.21, 0.022, 0.85), mat=WOOD, bev=0.008, rings=[5, 3, 2][l], noise=[0.003, 0, 0][l], seed=77), basis(d) , o0 + d * 0.15))
        # silt banked against the hull
        n, m = [60, 22, 9][l], [12, 6, 3][l]; a = np.linspace(0, TAU, n + 1); q = np.linspace(0, 1, m); Q_, A_ = np.meshgrid(q, a, indexing='ij'); ir = 1 + 0.30 * vnoise(np.stack([np.cos(A_) * 2.3, np.sin(A_) * 2.3 + 7], -1)) + 0.10 * vnoise(np.stack([np.cos(A_) * 7, np.sin(A_) * 7], -1)); rx = 0.55 + 1.45 * Q_ * ir; rz = 4.0 + 1.6 * Q_ * ir; X = np.cos(A_) * rx + 0.15; Z = np.sin(A_) * rz; h = 0.44 * (1 - Q_) ** 1.5 * (0.75 + 0.5 * vnoise(np.stack([X * 0.7, Z * 0.7], -1))) + 0.012 * vnoise(np.stack([X * 3.1, Z * 3.1], -1)) * (1 - Q_ ** 4) - 0.06 * Q_ ** 3      # wind-blown dust: the same material as the ground, so its foot disappears into it
        h[:, -1] = h[:, 0]; s_ = sheet(np.stack([X, h, Z], -1), mat='M_dust_ground', crease=180); f = np.cross(s_.P[s_.T[:, 1]] - s_.P[s_.T[:, 0]], s_.P[s_.T[:, 2]] - s_.P[s_.T[:, 0]]); 
        if f[:, 1].sum() < 0: s_.T = s_.T[:, ::-1]
        A.append(s_)
        X, Z = np.meshgrid(np.linspace(-1, 1, [16, 7, 3][l]), np.linspace(-1, 1, [40, 14, 5][l])); xz = np.stack([X * 0.95 * np.sqrt(np.clip(1 - Z ** 2, 0, 1)) + 0.12, Z * 4.35], -1); Y = 0.30 + 0.10 * vnoise(xz * 0.8) + 0.018 * plates(xz * 3.2) - 0.12 * X ** 2 - 0.0 * Z; Y = Y + 0.10 * X; A.append(sheet(np.stack([xz[..., 0], Y, xz[..., 1]], -1), mat=CRACK, flip=True, crease=70))
        p.lod[l] = A
    # collider: hull skin as two sheets and a floor
    c = []
    t = np.linspace(-0.98, 0.98, 9)
    for side in (-1, 1):
        for off in (0.03, -0.09):
            P = np.array([np.stack(hull(t, np.full(9, s)), 1) for s in (0.15, 0.55, 1.03)]); P[..., 0] = np.maximum(P[..., 0] + off, 0.0); s = sheet(P * [side, 1, 1], mat='COL', flip=(side > 0) ^ (off < 0)); c.append(s)
    c = xf(c, R, t0); c.append(Part([(-0.75, 0.32, -3.9), (0.95, 0.42, -3.9), (0.95, 0.42, 3.9), (-0.75, 0.32, 3.9)], np.zeros((4, 2)), [[0, 2, 1], [0, 3, 2]], 'COL')); p.col = c
    p.empty('socket.01', (0.1, 1.0, 0.4)); p.empty('fx.01', (0, 0.6, 0)); p.ao = dict(dist=1.0, samples=64)
    return p


# ------------------------------------------------------------------ cart
def wheel(l, R=0.72, seed=0, broken=()):
    """Spoked wheel in the XY plane, axle on Z: turned hub, twelve shaved spokes, six felloes, iron tyre."""
    A = []; g = rng(seed); n = 12
    hub = np.array([(0.035, -0.17), (0.075, -0.165), (0.082, -0.13), (0.070, -0.115), (0.105, -0.07), (0.122, -0.04), (0.122, 0.04), (0.105, 0.07), (0.070, 0.115), (0.082, 0.13), (0.075, 0.165), (0.035, 0.17)])
    if l: hub = hub[[0, 1, 4, 7, 10, 11]] if l == 1 else hub[[1, 5, 6, 10]]
    A.append(xf(lathe(hub, [22, 11, 6][l], WOOD, crease=40), RX(np.pi / 2)))
    if l < 2:
        for z in (-0.142, 0.142): A.append(xf(lathe(np.array([(0.080, -0.013), (0.089, -0.010), (0.089, 0.010), (0.080, 0.013)]), [22, 11][l], IRON), RX(np.pi / 2), (0, 0, z)))
    for i in range(n):
        if i in broken: continue
        a = i * TAU / n + 0.13; d = np.array([np.cos(a), np.sin(a), 0]); m = [7, 3, 2][l]; u = np.linspace(0, 1, m); A.append(tube(d * (0.10 + (R - 0.17) * u)[:, None], np.interp(u, [0, 0.15, 0.6, 1], [0.030, 0.026, 0.019, 0.022]), [8, 5, 3][l], WOOD, up=np.array([0, 0, 1.0]), prof=np.tile([1.25, 1.0, 0.8, 1.0], 2)[:8].tolist() + [1.25] if l == 0 else None, cap=(False, False), voff=i))
    nf = 6
    for i in range(nf):
        a0, a1 = i * TAU / nf, (i + 1) * TAU / nf; e = [0.004, 0, 0][l]; m = [9, 4, 3][l]; th = np.linspace(a0 + e, a1 - e, m); w, h, b = 0.036, 0.075, 0.008; sec = np.array([(-h / 2 + b, -w), (h / 2 - b, -w), (h / 2, -w + b), (h / 2, w - b), (h / 2 - b, w), (-h / 2 + b, w), (-h / 2, w - b), (-h / 2, -w + b)]) if l < 2 else np.array([(-h / 2, -w), (h / 2, -w), (h / 2, w), (-h / 2, w)]); sec = np.vstack([sec, sec[:1]]); r = R - h / 2 - 0.008 + sec[:, 0]
        P = np.stack([np.cos(th)[:, None] * r, np.sin(th)[:, None] * r, np.repeat(sec[None, :, 1], m, 0)], -1); per = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(sec, axis=0), axis=1))]); s = sheet(P, np.stack([np.repeat(per[None], m, 0), np.repeat((th * R)[:, None], len(sec), 1)], -1) + g.uniform(0, 4, 2), WOOD, crease=60); f = np.cross(s.P[s.T[:, 1]] - s.P[s.T[:, 0]], s.P[s.T[:, 2]] - s.P[s.T[:, 0]]); ce = P[:, :-1].mean(1)
        if (f * (s.P[s.T[:, 0]] - ce[s.T[:, 0] // len(sec)])).sum() < 0: s.T = s.T[:, ::-1]
        A.append(s)
    th = np.linspace(0, TAU, [49, 25, 13][l]); q = np.array([(R - 0.010, -0.034), (R + 0.004, -0.032), (R + 0.004, 0.032), (R - 0.010, 0.034)]); P = np.stack([np.cos(th)[:, None] * q[:, 0], np.sin(th)[:, None] * q[:, 0], np.repeat(q[None, :, 1], len(th), 0)], -1); s = sheet(P, mat=IRON, crease=40); f = np.cross(s.P[s.T[:, 1]] - s.P[s.T[:, 0]], s.P[s.T[:, 2]] - s.P[s.T[:, 0]])
    if (f * s.P[s.T[:, 0]] * [1, 1, 0]).sum() < 0: s.T = s.T[:, ::-1]
    A.append(s)
    return A


def cart():
    """Ox-cart: two bamboo-and-timber shafts meet at the yoke in front (+Z); the bed sits over the axle; shafts rest on the ground."""
    p = Piece('cart'); g0 = rng(85); ay, az = 0.71, -0.75; tip = np.array([0, 0.30, 2.75]); pitch = np.arctan2((ay + 0.12) - 0.30, 2.75 - az)
    for l in (0, 1, 2):
        A = []; g = rng(86)
        A += xf(wheel(l, 0.72, 1), RY(np.pi / 2) @ RZ(0.2), (-0.92, ay, az)); A += xf(wheel(l, 0.72, 2, broken=(4, 5)), RZ(np.radians(-5)) @ RY(np.pi / 2) @ RZ(0.9), (0.94, ay, az))
        A += log((-1.10, ay, az), (1.12, ay, az), 0.048, l, 180, bend=0.002, taper=1, knob=0.03)
        A.append(xf(boxz((1.36, 0.13, 0.13), mat=WOOD, bev=0.015, rings=[5, 3, 2][l], noise=[0.004, 0, 0][l], seed=3), t=(0, ay + 0.075, az)))
        def S(x, z, dy=0.0):                 # the shaft plane
            u = (z - az) / (2.75 - az); return np.array([x * (1 - 0.88 * smoothstep(0.18, 1.0, u)) , (ay + 0.17) + (0.30 - ay - 0.17) * u + dy, z])
        for s in (-1, 1):
            z = np.linspace(-1.95, 2.78, [22, 9, 4][l]); q = np.array([S(s * 0.52, zz) for zz in z]); A.append(tube(q, np.linspace(0.052, 0.040, len(z)), [10, 6, 4][l], WOOD, prof=None, voff=s))
        zs = np.linspace(-1.86, 0.62, [23, 12, 4][l])
        for i, z in enumerate(zs):              # bed of split bamboo
            if i in (9, 10, 16) and l == 0: continue
            hw = 0.80; c = S(0.0, z, 0.07); A.append(bamboo(c + [-hw + g.normal(0, 0.02), g.normal(0, 0.004), 0], c + [hw + g.normal(0, 0.02), g.normal(0, 0.004), 0], 0.026 * [1, 1.6, 3][l], l, i, node=0.4, bend=0.006))
        for s in (-1, 1):
            q0, q1 = S(0, -1.90, 0.115), S(0, 0.66, 0.115); A.append(bamboo(q0 + [s * 0.74, 0, 0], q1 + [s * 0.74, 0, 0], 0.030, l, 40 + s, bend=0.005))
            zz = np.linspace(-1.78, 0.55, 7)
            for i, z in enumerate(zz):
                if s > 0 and i == 5: continue
                c = S(0, z, 0.10) + [s * 0.75, 0, 0]; A.append(xf(log((0, 0, 0), (s * 0.13, 0.50 if not (s > 0 and i == 4) else 0.24, 0), 0.017, l, 50 + i, bend=0.03), t=c)[0])
            a, b = S(0, -1.84, 0.57) + [s * 0.87, 0, 0], S(0, 0.60 if s < 0 else -0.35, 0.57) + [s * 0.87, 0, 0]; A.append(bamboo(a, b, 0.021, l, 60 + s, bend=0.01)); a, b = S(0, -1.84, 0.34) + [s * 0.815, 0, 0], S(0, 0.60, 0.34) + [s * 0.815, 0, 0]; A.append(bamboo(a, b, 0.017, l, 62 + s, bend=0.01))
            if l == 0:
                for i, z in enumerate(zz):
                    A += lashing(S(0, z, 0.115) + [s * 0.745, 0, 0], (0, 0, 1), 0.036, 0, 3, 0.006, i, cross=(1, 0, 0)); 
                    if not (s > 0 and i >= 4): A += lashing(S(0, z, 0.57) + [s * 0.87, 0, 0], (0, 0, 1), 0.024, 0, 2, 0.0055, i)
        # yoke with pins and a rag of cloth
        y = np.array([[-0.86, 0.36, 2.66], [-0.45, 0.43, 2.67], [0, 0.375, 2.68], [0.45, 0.43, 2.67], [0.86, 0.36, 2.66]]); A.append(tube(resample(y, n=[24, 10, 4][l]), np.interp(np.linspace(0, 1, [24, 10, 4][l]), [0, 0.08, 0.5, 0.92, 1], [0.03, 0.045, 0.052, 0.045, 0.03]), [10, 6, 4][l], WOOD, round_cap=[2, 0, 0][l]))
        if l < 2:
            for x in (-0.72, -0.28, 0.28, 0.72): A.append(tube(np.array([[x, 0.22, 2.66], [x + 0.003, 0.42, 2.665], [x, 0.60, 2.67]]), [0.012, 0.014, 0.017], [7, 4][l], WOOD))
            A += lashing((0, 0.35, 2.70), (0, 0, 1), 0.070, l, 5, 0.009, 9, cross=(1, 0, 0)); A += wrap_cloth((-0.55, 0.415, 2.67), (1, -0.1, 0), 0.052, 0.10, l, 6, tail=0.30)
            # what was left behind on the bed
            A += xf(split_log(1.1, 0.07, l, 5), euler(-pitch, 0.4, 0.3), S(0.2, -1.1, 0.17)); A.append(xf(pot(sc(MATKA, 0.8), l, 21, wob=0.03, inner=0.7), euler(-0.2, 0, 1.75), S(-0.30, -1.35, 0.27)))
            n, m = [20, 8][l], [14, 6][l]; X, Z = np.meshgrid(np.linspace(-0.34, 0.34, m), np.linspace(-0.55, 0.40, n)); Y = 0.05 + 0.05 * np.maximum(vnoise(np.stack([X * 5, Z * 5], -1)), -0.3) + 0.012 * vnoise(np.stack([X * 16, Z * 12], -1)); P = np.stack([X + 0.03 * np.sin(Z * 9), Y, Z], -1).reshape(-1, 3) @ RX(-pitch).T; P = P.reshape(n, m, 3) @ RX(2 * pitch).T + S(0.25, -0.12, 0.09); A += sheet(P, mat=CLOTH, flip=True, double=True, crease=180)
        p.lod[l] = A
    bed = np.arctan2(ay + 0.17 - 0.30, 2.75 - az)
    p.col = [col(1.66, 0.14, 2.56, (0, ay + 0.24, -0.62), RX(bed)), col(0.12, 0.45, 2.5, (-0.84, ay + 0.55, -0.62), RX(bed)), col(0.12, 0.45, 1.6, (0.84, ay + 0.55, -1.05), RX(bed)), xf(lathe([(0.72, -0.05), (0.72, 0.05)], 10, 'COL'), RZ(np.pi / 2), (-0.92, ay, az)), xf(lathe([(0.72, -0.05), (0.72, 0.05)], 10, 'COL'), RZ(np.pi / 2 - 0.087), (0.94, ay, az)),
             col(0.5, 0.14, 2.2, (0, 0.50, 1.75), RX(bed)), col(1.7, 0.14, 0.14, (0, 0.40, 2.67)), col(1.8, 0.14, 0.14, (0, ay, az))]
    p.empty('socket.01', (0, 1.15, -0.7)); p.ao = dict(dist=0.7, samples=64)
    return p


# ------------------------------------------------------------------ bones
def deer_bones():
    """A chital stag, half under the dust: skull and lyre antlers, spine, a cage of ribs, a scatter of long bones."""
    p = Piece('deer_bones'); g = rng(95); ch = []
    C = lambda P, r, **k: ch.append(sdf.Chain(np.asarray(P, float), r, **k))
    # spine: vertebrae as beads with a dorsal spine each
    sp = resample([[-0.78, 0.045, -0.10], [-0.50, 0.12, -0.02], [-0.10, 0.17, 0.02], [0.30, 0.12, -0.02], [0.52, 0.05, -0.14]], n=23); T, N, B_ = frames(sp)
    for i in range(23):
        a, b = sp[i] - T[i] * 0.014, sp[i] + T[i] * 0.014; C([a, b], [0.021, 0.021], k=0.010, seed=i)
        h = 0.055 + 0.035 * np.exp(-((i - 16) / 5) ** 2); lean = norm(np.array([0.2, 0.55, 0.65]))
        C([sp[i], sp[i] + lean * h * 0.6, sp[i] + lean * h - T[i] * 0.02], [0.012, 0.007, 0.005], k=0.012, seed=i)
        for s in (-1, 1): C([sp[i], sp[i] + norm(np.cross(lean, T[i])) * s * 0.045], [0.010, 0.005], k=0.012, seed=i)
    # ribs: far side rises in arches, near side has fallen outwards
    for i in range(11):
        j = 8 + i; c = sp[j]; L = 0.40 * (0.62 + 0.38 * np.sin(np.pi * (i + 2) / 13)); t = np.linspace(0, 1, 9)
        far = np.stack([c[0] - 0.09 * t + 0.02 * np.sin(i * 2.1), c[1] + 0.02 + L * 0.66 * np.sin(np.pi * t * 0.92) * (1 - 0.18 * t), c[2] - 0.02 - L * 0.80 * (1 - np.cos(np.pi * t * 0.80)) * 0.62], 1)
        if i not in (4,): C(far if i != 7 else far[:5], np.linspace(0.0105, 0.0065, 9)[:len(far) if i != 7 else 5], k=0.012, seed=30 + i)
        if i % 3 != 1:
            near = np.stack([c[0] - 0.10 * t + g.normal(0, 0.03) * t, np.maximum(c[1] * (1 - t) ** 1.3 + 0.055 * np.sin(np.pi * t) + 0.004, -0.02 * t), c[2] + 0.03 + L * 0.95 * t + g.normal(0, 0.04) * t], 1); C(near, np.linspace(0.0105, 0.006, 9), k=0.012, seed=50 + i)
    # pelvis, scapula, long bones with knuckled ends
    C([[-0.80, 0.05, -0.17], [-0.86, 0.09, -0.08], [-0.82, 0.055, 0.03]], [0.020, 0.026, 0.020], k=0.02); C([[-0.86, 0.09, -0.08], [-0.98, 0.10, -0.15]], [0.022, 0.030], k=0.02); C([[-0.86, 0.09, -0.08], [-0.98, 0.07, 0.01]], [0.022, 0.028], k=0.02)
    for (a, b, r) in (([-0.72, 0.018, 0.36], [-0.40, 0.03, 0.46], 0.013), ([-1.02, 0.015, 0.22], [-0.78, 0.022, 0.42], 0.012), ([0.10, 0.012, 0.62], [0.40, 0.016, 0.55], 0.011), ([0.44, 0.012, 0.42], [0.62, 0.014, 0.60], 0.010), ([-0.30, 0.012, -0.52], [-0.02, 0.014, -0.60], 0.012)):
        a, b = np.array(a), np.array(b); u = np.linspace(0, 1, 9)[:, None]; C(a + (b - a) * u, np.interp(u[:, 0], [0, 0.10, 0.22, 0.78, 0.9, 1], [1.7, 1.75, 0.95, 0.95, 1.75, 1.6]) * r, k=0.008); sd = norm(np.cross(b - a, [0, 1, 0]))
        for e in (a, b):
            for s in (-1, 1): C([e - sd * s * r, e + sd * s * r * 1.4], [r * 0.9, r * 1.1], k=0.012)
    # skull, turned to the sky
    hs, hd = np.array([0.80, 0.105, -0.20]), norm(np.array([0.86, -0.30, 0.34])); up = norm(np.array([0.30, 0.94, 0.08]) - hd * np.dot([0.30, 0.94, 0.08], hd)); sd = np.cross(hd, up); K = lambda x, y, z: hs + hd * x + up * y + sd * z
    C([K(-0.055, 0.012, 0), K(0.0, 0.022, 0), K(0.05, 0.010, 0)], [0.040, 0.047, 0.040], k=0.02); C([K(0.05, 0.004, 0), K(0.13, -0.010, 0), K(0.215, -0.028, 0)], [0.036, 0.025, 0.014], k=0.02)
    for s in (-1, 1):
        C([K(0.215, -0.030, s * 0.008), K(0.245, -0.036, s * 0.010)], [0.010, 0.005], k=0.012); C([K(0.02, 0.0, s * 0.052), K(0.07, -0.012, s * 0.046), K(0.11, -0.022, s * 0.026)], [0.010, 0.010, 0.008], k=0.010); C([K(0.045, 0.030, s * 0.040), K(0.078, 0.022, s * 0.034)], [0.010, 0.008], k=0.010)
        C([K(0.02, -0.040, s * 0.028), K(0.10, -0.045, s * 0.022), K(0.17, -0.040, s * 0.014)], [0.009, 0.010, 0.006], k=0.010)
        # three-tined antler: brow, then the lyre fork
        be = [K(-0.018, 0.055, s * 0.030), K(-0.045, 0.130, s * 0.070), K(-0.13, 0.27, s * 0.17), K(-0.20, 0.42, s * 0.215), K(-0.19, 0.56, s * 0.19), K(-0.15, 0.68, s * 0.150)]; q = resample(be, n=26); C(q, np.interp(np.linspace(0, 1, 26), [0, 0.04, 0.10, 0.6, 1], [0.017, 0.019, 0.0135, 0.0105, 0.0035]), k=0.010, flute=0.16, nf=7, seed=5)
        C(resample([K(-0.022, 0.075, s * 0.036), K(0.03, 0.12, s * 0.055), K(0.055, 0.21, s * 0.062)], n=9), np.linspace(0.011, 0.003, 9), k=0.012); C(resample([K(-0.20, 0.42, s * 0.215), K(-0.25, 0.49, s * 0.20), K(-0.27, 0.56, s * 0.17)], n=8), np.linspace(0.009, 0.003, 8), k=0.012)
    # lower jaw lying apart
    for s in (-1, 1): C(resample([[0.86, 0.045, 0.13 + s * 0.030], [0.93, 0.018, 0.19 + s * 0.026], [1.04, 0.014, 0.25 + s * 0.012], [1.08, 0.014, 0.275 + s * 0.004]], n=9), np.linspace(0.013, 0.007, 9), k=0.010)
    orb = [(K(0.052, 0.012, s * 0.052), 0.022) for s in (-1, 1)] + [(K(0.225, -0.012, 0), 0.012)]
    def carve(X, d):
        for c, r in orb: d = smax(d, -(np.linalg.norm(X - c, axis=1) - r), 0.006)
        return d + 0.0012 * vnoise(X * 45)
    f = sdf.Field(ch, extra=carve); Pd, Td = f.mesh(0.0062)
    keep = (Pd[Td][:, :, 1].max(1) > -0.03); Td = Td[keep]; uq, inv = np.unique(Td, return_inverse=True); Pd = Pd[uq]; Td = inv.reshape(-1, 3); Nd = bl.vnormals(Pd, Td)
    for l in (0, 1, 2):
        P, T = bl.decimate(Pd, Td, [15000, 4200, 800][l]); q = Part(P, P[:, :2], T, BONE, N=norm(bl.vnormals(P, T) * 0.5 + Nd[bl.nearest(Pd, P)] * 0.5) if l == 0 else bl.vnormals(P, T)); A = [boxuv(q)]
        n = [44, 18, 7][l]; X, Z = np.meshgrid(np.linspace(-1.35, 1.35, n), np.linspace(-0.95, 0.95, n * 7 // 10)); r = np.sqrt((X / 1.35) ** 2 + (Z / 0.95) ** 2); Y = 0.055 * np.exp(-((X + 0.1) / 0.75) ** 2 - ((Z + 0.05) / 0.38) ** 2) + 0.045 * np.exp(-((X - 0.72) / 0.25) ** 2 - ((Z + 0.22) / 0.2) ** 2) + 0.018 * vnoise(np.stack([X * 4, Z * 4], -1)) * (1 - np.clip(r, 0, 1)) - 0.09 * smoothstep(0.65, 1.0, r); A.append(sheet(np.stack([X, Y, Z], -1), mat='M_dust_ground', flip=True, crease=180))
        p.lod[l] = A
    p.col = [col(1.2, 0.22, 0.4, (-0.1, 0.11, -0.08))]; p.empty('fx.01', (0.8, 0.2, -0.2)); p.ao = dict(dist=0.25, samples=64)
    return p
