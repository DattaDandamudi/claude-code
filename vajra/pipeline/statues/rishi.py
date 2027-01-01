"""rishi_seated_embers: Dadhichi in his last meditation, cross-legged on a kusha mat. 1.1 x 1.3 x 1 m. Returned in world metres, mat on y = 0."""
from dress import *
SC, Y0 = 1.07, .050; EXTRA = {}


def sculpt(h=.006):
    f = Figure('rishi', h, pad=(.05, .24, .06), full=.0015); v = f.v; J = f.J; T = np.linspace; rng = np.random.default_rng(8)
    f.face_closed()
    # skin over bone: ribs, collar bones, breast bone
    nk = f.along(['neck01'], .1)[0]
    for s in (1, -1):
        for i in range(5):
            y = nk[1] - .140 - .040 * i; P = np.array([[s * (.020 + .115 * t), y - .030 * t - .018 * t * t, .30] for t in T(0, 1, 14)]); q = f.keep(v.snap(P, (0, 0, -1), .5), .01); v.stroke(q, np.interp(T(0, 1, len(q)), [0, .5, 1], [.004, .010, .006]), .0040, v.normal(q, 3), k=.016); v.stroke(q - [0, .020, 0], .005, .0022, k=.018, op=CUT)
        q = f.keep(v.snap(np.array([[s * (.022 + .13 * t), nk[1] - .035 + .020 * t, .30] for t in T(0, 1, 12)]), (0, 0, -1), .5), .01); v.stroke(q, .008, k=.012); v.stroke(q + [0, .022, 0], .010, .007, k=.02, op=CUT)
    # dhoti over the folded legs
    bones = [(J[a][0], J[b][0] if b else J[a][1]) for K in 'LR' for a, b in ((f'upperleg01.{K}', f'lowerleg01.{K}'), (f'lowerleg01.{K}', f'foot.{K}'))]; wy = f.along('spine05', .1)[0][1]
    hy = (J['wrist.L'].mean(0)[1] + J['wrist.R'].mean(0)[1]) / 2; v.ell((0, hy - .104, .15), (.22, .062, .13), .035); v.ell((0, hy - .165, .20), (.30, .05, .13), .05); v.ell((0, wy - .065, -.055), (.15, .085, .055), .04)                      # the cloth sags between the thighs and carries the hands
    hands = [J[f'wrist.{K}'].mean(0) for K in 'LR'] + [J[f'foot.{K}'].mean(0) for K in 'LR'] + [J[f'{b}.{K}'][i] for K in 'LR' for b, i in (('foot', 1), ('toe1-1', 0), ('toe1-1', 1), ('toe3-1', 0), ('toe3-1', 1), ('toe5-1', 0), ('toe5-1', 1))]; nl = len(bones); bones.append((np.array([0, wy - .10, -.02]), np.array([0, wy + .05, -.03])))
    def cloth(X, Y, Z):
        X, Y, Z = np.broadcast_arrays(X, Y, Z); G = np.stack([X, Y, Z], -1); bd = None; w = 0; h_ = np.min([np.linalg.norm(G - q, axis=-1) for q in hands], axis=0)
        for n, (a, b) in enumerate(bones):
            d = b - a; L = np.linalg.norm(d); d = d / L; r = G - a; t = np.clip((r @ d) / L, 0, 1); q = r - (t * L)[..., None] * d; D = np.linalg.norm(q, axis=-1)
            if n == nl: ph = np.arctan2(G[..., 0], G[..., 2] + .03) * 5.5 + (G[..., 1] - wy) * 9; D = D - .05
            else: th = np.arctan2(q[..., 1], q @ np.cross(d, [0, 1., 0])); ph = (t * L * 15 + .9 * np.sin(th + n) + .35 * np.sin(3 * th + 2 * n)) if n % 2 == 0 else (t * L * 11 + 1.3 * np.sin(th * 1. + n))
            fo = np.abs(np.sin(ph * pi)) ** .6
            if bd is None: bd, w = D, fo
            else: k = ss(.02, -.02, D - bd); w = w * (1 - k) + fo * k; bd = np.minimum(bd, D)
        return (.007 + .0065 * w) * ss(wy + .030, wy + .024, Y + .02 * Z) * ss(.062, .078, h_)
    lo = np.array([-.56, -.02, -.24]); v.push(cloth, lo, (.56, wy + .06, .50)); wy += .02
    P, N = f.loop(*f.along('spine05', .36), .3, 90); v.stroke(P + N * .003, .014, .008, N, k=.008, ng=3, ga=.4)
    # the hands rest one in the other: nothing to add. Thread and rudraksha
    f.thread(); [f.necklace(d, r, None) for d, r in ((.055, .0060), (.150, .0068), (.235, .0068))]
    for K in 'LR': P, N = f.loop(*f.along([f'upperarm01.{K}', f'upperarm02.{K}'], .5)); beads(v, P, .0062, cling=False); P, N = f.loop(*f.along([f'lowerarm01.{K}', f'lowerarm02.{K}'], .82)); beads(v, P, .0055, cling=False)
    body = v.D.copy()
    # ---- hair: matted ropes drawn up off brow and nape, wound into a high knot
    hp = f.hp; top = hp(0, .128, -.088); cr = hp(0, .035, -.088); R = f.H
    for a in T(0, 2 * pi, 35)[:-1]:
        d = np.array([math.sin(a), 0, math.cos(a)]); lo_ = -.005 + (.068 + rng.uniform(-.005, .005)) * max(0, d[2]) - .055 * max(0, -d[2]); o = hp(*(np.array([0, 0, -.088]) + d * [.100, 0, .125] + [0, lo_, 0])); q = [v.cling([p])[0] for p in (o * (1 - t) + top * t + (o - cr) * .25 * math.sin(t * pi) for t in (0, .25, .5, .78))]; Q = spline(q + [top + R @ (d * .018) + R[:, 1] * .006], 16); n = unit(Q - cr); j = rng.uniform(.9, 1.15); u = T(0, 1, len(Q)); v.stroke(Q + n * (.002 - .006 * np.clip(1 - u / .16, 0, 1))[:, None], .0100 * j * np.interp(u, [0, .2, 1], [.35, 1, 1]), .0080 * np.interp(u, [0, .2, 1], [.35, 1, 1]), n, k=.0035, ng=3, ga=.45)
    for i, (r, y, w) in enumerate(((.040, .008, .0165), (.043, .034, .0170), (.037, .059, .0160), (.027, .080, .0145))): a = T(0, 2 * pi, 50) + i; q = top + np.outer(np.sin(a) * r, R[:, 0]) + np.outer(np.cos(a) * r, R[:, 2]) + np.outer(y + .006 * np.sin(a * 2 + i), R[:, 1]); v.stroke(q, w, w * .95, R[:, 1], k=.004, ng=4, ga=.35, nb=34, ba=.12)
    v.ell(top + R[:, 1] * .052, (.034, .050, .034), .008, R=R); lock(v, spline([top + R[:, 1] * .085, top + R @ np.array([.015, .108, .0]), top + R @ np.array([.038, .098, .012])], 10), .015, .013, k=.006, taper=(1, .9, .2))
    bk = v.along if False else None
    for lay, n in ((0, 15), (1, 11)):                                                             # ropes down the back and shoulders
        for i, a in enumerate(T(98 + 8 * lay, 262 - 8 * lay, n)):
            a = math.radians(a); d = np.array([math.sin(a), 0, math.cos(a)]); o = hp(*(np.array([0, .012 + .018 * lay, -.088]) + d * [.088, 0, .112])); L = rng.uniform(.27, .44) - .06 * lay; q = [o]; p = o.copy()
            for t in range(8): p = p + np.array([d[0] * (.014 if t < 3 else .004) + rng.normal(0, .004), -L / 8, -.004]); x = v.at([p])[0]; p = p + v.normal([p])[0] * np.clip(.009 + .006 * lay - x, -.006, .016); q.append(p.copy())
            v.stroke(spline(np.array(q), 20), T(.0135, .0080, 21), None, k=.0045, ng=3, ga=.35, nb=40, ba=.14)
    for s in (1, -1):                                                                             # two ropes forward over the collar bones
        for i in range(2): o = hp(s * (.083 + .006 * i), -.045, -.070 - .02 * i); q = [o]; p = o.copy(); L = .24 - .05 * i
        for t in range(8): p = p + np.array([s * .006, -L / 8, .016]); x = v.at([p])[0]; p = p + v.normal([p])[0] * np.clip(.008 - x, -.012, .018); q.append(p.copy())
        v.stroke(spline(np.array(q), 20), T(.011, .007, 21), None, k=.004, ng=3, ga=.35, nb=40, ba=.14)
    f.beard(.27); tag = Vol.__new__(Vol); tag.D = np.clip((body - v.D) / .003, 0, 1).astype(F); at = np.array([0, Y0 - .025, -.145]); tag.lo, tag.h, tag.n = v.lo * SC + at, v.h * SC, v.n; EXTRA.update(hair=tag.D.astype(np.float16), hair_lo=tag.lo, hair_h=tag.h, waist=wy * SC + at[1], hands=np.array(hands[:2]) * SC + at, feet=np.array(hands[2:]) * SC + at)
    w = Vol((-.60, 0, -.43), (.60, 1.34, .62), h); w.put(v, np.column_stack([np.eye(3), at]), SC, k=.004)
    # kusha-grass mat: bound bundles of straw
    for i, z in enumerate(np.arange(-.395, .405, .034)): hx = .565 * math.sqrt(max(.06, 1 - (z / .50) ** 4)); w.stroke([(-hx, .026, z), (0, .029, z + .003 * (-1) ** i), (hx, .026, z)], .0185, .022, k=.006, ng=5, ga=.35, nb=6, ba=.08)
    w.field(lambda X, Y, Z: Y * 0 + np.maximum(-Y, np.maximum(Y - .03, (np.abs(X / .56) ** 4 + np.abs(Z / .41) ** 4) ** .25 * .41 - .40)), (-.60, 0, -.43), (.60, .06, .43), .004); w.D = np.maximum(w.D, -w.ax(1)[None, :, None].astype(F)); return w


def finish(v): v.weather(.0008, 22, 4, 5); return v


if __name__ == '__main__': run.main(sculpt, finish, ((0, 4), (40, 10), (90, 5), (180, 8)))
