"""indra_relief: Indra on the four-tusked Airavata, thunderbolt raised, in an arched niche. 4 x 5 x 0.7 m. An old panel: rain-worn, one corner gone."""
from dress import *


def king(h):
    f = Figure('indra', h, full=.007, hs=1.12); v = f.v; J = f.J; f.face(k=1.6, lw=1.22, lk=.62); f.crown(.33); f.hair(); f.earrings(.027); T = np.linspace
    for d, r, w, p in ((.040, .0052, .010, None), (.085, .0062, None, None), (.130, .0055, .012, .020)): f.necklace(d, r, w, pend=p)
    f.thread(); bt = f.belt(); f.skirt(bt, .86); c, ax = f.along(['spine03', 'spine02'], .45); P, N = f.loop(c, ax, .3, 100); v.stroke(P + N * .002, .011, .006, N, k=.003, sq=.35); beads(v, P + N * .007, .0045, cling=False)
    for K in 'LR': f.band([f'upperarm01.{K}', f'upperarm02.{K}'], .55, kind='armlet'); f.band([f'lowerarm01.{K}', f'lowerarm02.{K}'], .86, .010); f.band([f'lowerarm01.{K}', f'lowerarm02.{K}'], .76, .006); f.band([f'lowerleg01.{K}', f'lowerleg02.{K}'], .90, .012, bead=.0055)
    # vajra: two closed buds of prongs on a waisted grip
    g = f.along('wrist.R', 1.)[0] + (.002, .054, .030); ax = unit([.86, .50, .10]); R = frame(unit(np.array([0, 0, 1.]) - ax * ax[2]), ax); z_ = 1.55; v.lathe(g - ax * .05 * z_, [(.017, 0), (.013, .05 * z_), (.017, .10 * z_)], R=R, k=.002)
    for s in (1, -1):
        b = g + ax * s * .05 * z_; v.lathe(b, [(.030 * z_, -.008), (.034 * z_, 0), (.030 * z_, .008)], R=R, k=.002); v.ell(b + ax * s * .012 * z_, (.024 * z_, .016 * z_, .024 * z_), .003, R=R); v.stroke(spline([b, b + ax * s * .10 * z_, b + ax * s * .155 * z_], 8), (.014, .016, .004), k=.003)
        for i in range(5): d = R[:, 0] * math.sin(i * 2 * pi / 5 + .3) + R[:, 2] * math.cos(i * 2 * pi / 5 + .3); v.stroke(spline([b + d * .012, b + (ax * s * .025 + d * .044) * z_, b + (ax * s * .070 + d * .050) * z_, b + (ax * s * .115 + d * .020) * z_, b + ax * s * .140 * z_], 16), T(.0135, .0065, 17), k=.003)
    return v


def sculpt(h=.012):
    v = Vol((-2.02, 0, -.37), (2.02, 5.02, .37), h); zb = -.20; T = np.linspace; a = T(0, pi, 70)
    v.box((0, 2.5, -.275), (2.0, 2.5, .075), rd=.02)
    # niche: turned pilasters, vase capitals, arch of three mouldings with flame leaves
    for s in (1, -1):
        x = s * 1.76; v.box((x, 1.72, -.13), (.17, 1.42, .11), rd=.014); v.box((x, .42, -.10), (.215, .10, .15), rd=.014); v.box((x, 3.16, -.10), (.21, .055, .15), rd=.014); v.lathe((x, 2.86, -.13), [(.16, 0), (.20, .05), (.215, .11), (.17, .18), (.14, .21), (.19, .25), (0, .25)], k=.006)
        for y in np.arange(.72, 2.80, .30): rosette(v, (x, y, -.018), (0, 0, 1), .108, petals=10, h=.026); v.box((x, y - .15, -.022), (.160, .012, .014), rd=.004)
        for dx in (-.148, .148): b = np.arange(.56, 2.84, .042); v.balls(np.stack([0 * b + x + dx, b, 0 * b - .020], 1), .0165, .002)
    ar = lambda r, ry, z: np.stack([np.cos(a) * r, 3.20 + np.sin(a) * ry, 0 * a + z], 1)
    v.stroke(ar(1.70, 1.50, -.13), .115, .085, (0, 0, 1), k=.006, sq=.3); v.stroke(ar(1.575, 1.38, -.10), .022, .04, (0, 0, 1), k=.005); v.stroke(ar(1.825, 1.625, -.10), .022, .04, (0, 0, 1), k=.005); R_ = resample(ar(1.70, 1.50, -.04), .165); beads(v, ar(1.53, 1.335, -.13), .020, cling=False)
    for i, p in enumerate(R_[1:-1]): t = unit(np.array([p[0], p[1] - 3.2, 0])); snail(v, p, .072, (0, 0, 1), t * (1 if i % 2 else -1), flip=1 if p[0] > 0 else -1, h=.35, k=.006)
    for s in (1, -1):                                                                             # creeper in the spandrels
        P = spline([(s * 1.90, 3.45, zb + .02), (s * 1.86, 4.1, zb + .02), (s * 1.55, 4.62, zb + .02), (s * .95, 4.88, zb + .02)], 30); P[:, 0] = np.clip(P[:, 0], -1.93, 1.93); scroll(v, P, .024, k=.006, every=3, curl=.100, side=s)
    v.box((0, .085, -.02), (1.98, .085, .34), rd=.02); v.box((0, .235, -.02), (1.94, .065, .31), rd=.03); v.push(lambda X, Y, Z: petal_box(X, (Y - .17) / .13, Z + .02, 1.94, .31, .13) * 1.3, (-2, .17, -.05), (2, .30, .37)); b = np.arange(-1.90, 1.91, .055); v.balls(np.stack([b, 0 * b + .325, 0 * b + .245], 1), .022, .002); v.box((0, .33, -.06), (1.90, .03, .29), rd=.015)
    # ---- Airavata in profile, walking on clouds
    sc = 1.065; E = run.cached('elephant', .007 if h < .009 else .012); E.D = np.maximum(E.D, (.275 - E.ax(1))[None, :, None].astype(F))
    for s in (1, -1): E.stroke(spline([(s * .10, 1.34, .92), (s * .20, 1.27, 1.03), (s * .30, 1.10, 1.20), (s * .33, 1.05, 1.38), (s * .31, 1.13, 1.52)], 20), T(.050, .010, 21), k=.01)
    B = Vol((-1.75, .30, -1.1), (1.85, 3.0, 1.1), h); B.put(E, np.column_stack([rot((0, 1, 0), 90), [-.02, .42 - .275 * sc, 0]]), sc, k=.005); v.add(B.squash(.34, 0.), k=.015) if False else v.put(B.squash(.34, 0.), np.column_stack([np.eye(3), [0, 0, -.10]]), 1., k=.02); del B
    for i, x in enumerate(np.arange(-1.50, 1.55, .215)):
        for j, (dx, dy, r) in enumerate(((0, 0, .095), (.10, .055, .062))): snail(v, (x + dx, .42 + dy - .01 * (i % 2), .02 + .03 * (i % 2)), r, (0, .1, 1), (0, -1, 0), flip=1 if i % 2 else -1, h=.35, k=.01)
    # ---- the king: halo, parasol, throne cloth
    sk = 1.54; ox, oy, oz = -.24, 1.045, -.02; hx, hy = ox - .04 * sk, oy + 1.50 * sk
    v.lathe((hx, hy, zb - .01), [(.52, 0), (.52, .045), (.49, .06), (.40, .055), (.39, .04), (0, .04)], (0, 0, 1), k=.006); c = T(0, 2 * pi, 200)[:-1]; beads(v, np.stack([hx + np.sin(c) * .445, hy + np.cos(c) * .445, 0 * c + zb + .05], 1), .017, cling=False)
    for t in T(0, 2 * pi, 33)[:-1]: d = np.array([math.sin(t), math.cos(t), 0]); n = np.array([d[1], -d[0], 0]); p = np.array([hx, hy, zb + .005]); lock(v, spline([p + d * .51, p + d * .575 + n * .016, p + d * .645 - n * .012], 8), .036, .026, k=.005, strands=2, taper=(.9, 1, .1))
    G = run.cached('indra', h / sk, king, 'dress'); off = .26 * ss(.34, .14, G.ax(0))[:, None] * ss(.64, .44, G.ax(1))[None] / G.h                 # the foot folded on the saddle is drawn back into the relief; from the front nothing moves
    k = np.arange(G.n[2])[None, None] + off[..., None]; k = np.minimum(k, G.n[2] - 1.001); i0 = k.astype(int); t = (k - i0).astype(F); G.D = np.take_along_axis(G.D, i0, 2) * (1 - t) + np.take_along_axis(G.D, i0 + 1, 2) * t; del k, i0, t
    zf = G.ax(2)[np.where((G.D < 0).any((0, 1)))[0].max()]; f2 = min(.62, ((.352 - oz) / sk - .335 * .62) / max(zf - .335, 1e-3)); print('limb front', round(zf, 3), 'limbs pressed to', round(f2, 3), flush=True); G = G.squash(.62, 0., (.335, f2)); v.put(G, np.column_stack([np.eye(3), [ox, oy, oz]]), sk, k=.006)
    g, t = np.array([.415, 2.27, .235]), np.array([.66, 2.93, .215]); ax = unit(t - g); v.stroke([g, t], .0215, k=.003); v.lathe(t, [(.030, -.02), (.036, 0), (.022, .018)], axis=ax, k=.003); v.stroke([t, t + ax * .15], (.022, .006), k=.004); v.stroke(spline([t + ax * .015, t + ax * .065 + (.045, 0, 0), t + ax * .05 + (.105, 0, 0), t - ax * .02 + (.125, 0, 0)], 14), (.020, .019, .016, .007), k=.004)      # the goad, hooked, upright in his left hand
    py = 4.08; v.stroke([(hx, hy, zb + .02), (hx, py, zb + .03)], .024, k=.005); D_ = Vol((hx - .72, py - .20, -.66), (hx + .72, py + .40, .66), h); q = np.array([hx, py, 0.]); D_.lathe(q, [(.56, -.02), (.58, .01), (.545, .07), (.45, .155), (.30, .215), (.12, .245), (.07, .25), (.055, .27), (.075, .285), (.05, .305), (0, .33)], k=.005, lobes=18, la=.020); beads(D_, ring(q + (0, .0, 0), .585), .019, cling=False); [tassel(D_, q + np.array([math.sin(t) * .565, -.02, math.cos(t) * .565]), .105, .022, k=.004) for t in T(-pi / 2, pi / 2, 19)]; v.put(D_.squash(.42, 0.), np.column_stack([np.eye(3), [0, 0, zb + .01]]), 1., k=.008)
    for s, cx, cy in ((1, .88, 3.72), (-1, -1.12, 3.95), (1, 1.06, 2.98)):                            # rain clouds he has won back
        for dx, dy, r in ((0, 0, .105), (-.16, -.03, .085), (.16, -.02, .09), (-.08, .09, .08), (.09, .09, .075)): snail(v, (cx + dx, cy + dy, zb + .005), r, (0, 0, 1), (0, -1, 0), flip=s * (1 if dx < .05 else -1), h=.30, k=.008)
        for i in range(7): x = cx - .18 + .06 * i; v.stroke([(x, cy - .12, zb), (x - .012, cy - .26 - .03 * (i % 3), zb)], (.008, .006), .010, k=.006)
    v.D = np.maximum(v.D, -v.ax(1)[None, :, None].astype(F)); return v


def finish(v):
    v.blur(.0034)
    def lost(X, Y, Z):                                                                            # the upper left corner broke off; a fracture runs down from it
        X, Y, Z = np.broadcast_arrays(X, Y, Z); w = fbm_arr(np.stack([X, Y, Z], -1).reshape(-1, 3).astype(np.float32), 2.2, 4, 7).reshape(X.shape); return -((X + 2.0) * .80 + (5.0 - Y) * .60 - .52 + .30 * w + .15 * Z)
    i = slice(None); E = Vol.__new__(Vol); v.field(lambda X, Y, Z: -lost(X, Y, Z), (-2.1, 3.9, -.4), (-.9, 5.1, .4), .01, op=CUT)
    rng = np.random.default_rng(2); q = resample(np.array([(-1.42, 4.38, 0), (-1.22, 3.9, 0), (-1.30, 3.3, 0), (-1.02, 2.7, 0), (-1.14, 2.3, 0)]), .09); q[1:-1, 0] += rng.normal(0, .022, len(q) - 2); q = v.snap(q + (0, 0, .36), (0, 0, -1), .7); v.stroke(q, np.linspace(.016, .005, len(q)), .030, k=.006, op=CUT)
    v.weather(.0032, 7, 5, 17, chip=.022, chipf=1.7, chipt=.27); return v


if __name__ == '__main__': import sys; run.main(king if 'fig=1' in sys.argv else sculpt, finish, ((0, 0), (32, 8)))
