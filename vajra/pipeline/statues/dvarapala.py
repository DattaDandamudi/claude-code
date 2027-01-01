"""dvarapala_relief: a door guardian in tribhanga under a makara arch, 2 x 4 x 0.8 m. High relief."""
from dress import *
from beast import Loc, face as simha


def figure(h=.006):
    f = Figure('dvarapala', h, full=.007, hs=1.13); v = f.v; J = f.J; f.face(k=1.3); f.crown(.31); f.hair(); f.earrings(.027)
    for d, r, w, p in ((.040, .0052, .010, None), (.085, .0062, None, None), (.125, .0052, .012, .020)): f.necklace(d, r, w, pend=p)
    f.thread(); bt = f.belt(); f.skirt(bt, .74); f.sash(bt, .46); c, ax = f.along(['spine03', 'spine02'], .45); P, N = f.loop(c, ax, .3, 100); v.stroke(P + N * .002, .011, .006, N, k=.003, sq=.35); beads(v, P + N * .007, .0045, cling=False)
    for K in 'LR': f.band([f'upperarm01.{K}', f'upperarm02.{K}'], .55, kind='armlet'); f.band([f'lowerarm01.{K}', f'lowerarm02.{K}'], .86, .010); f.band([f'lowerarm01.{K}', f'lowerarm02.{K}'], .76, .006); f.band([f'lowerleg01.{K}', f'lowerleg02.{K}'], .90, .012, bead=.0055)
    # the mace: lobed head on the ground, shaft up to the resting hand
    w = f.along('wrist.L', .9)[0] + (-.005, -.035, .035); g = np.array([w[0] + .03, 0, w[2] + .01]); ax = unit(w - g); L = np.linalg.norm(w - g); R = frame(np.cross([1, 0, 0], ax), ax)
    v.lathe(g, [(.045, 0), (.060, .02), (.045, .035), (.030, .045), (.095, .10), (.118, .17), (.105, .24), (.055, .30), (.034, .315), (.052, .33), (.030, .35), (.025, .42), (.038, .435), (.025, .45), (.023, L - .08), (.040, L - .065), (.024, L - .045), (.038, L - .02), (.030, L - .002), (0, L)], R=R, k=.003, lobes=0)
    for i in range(10): a = 2 * pi * i / 10; d = R[:, 0] * math.sin(a) + R[:, 2] * math.cos(a); y = np.linspace(.055, .295, 12); rr = np.interp(y, [.045, .10, .17, .24, .30], [.030, .095, .118, .105, .055]); v.stroke(g + np.outer(y, ax) + np.outer(rr, d), .0065, .006, d, k=.003)
    beads(v, ring(g + ax * .17, .121, tilt=R), .006, cling=False); return v


def sculpt(h=.012):
    v = Vol((-1.0, 0, -.40), (1.0, 4.02, .42), h); zb = -.22; F_ = run.cached('dvarapala', h / 1.62, figure, 'dress')
    v.box((0, 2, -.31), (1.0, 2.0, .09), rd=.015); a = np.linspace(0, pi, 60)
    # pilasters, arch and nimbus
    for s in (1, -1):
        x = s * .86; v.box((x, 1.30, -.17), (.125, 1.05, .12), rd=.012); v.box((x, .34, -.15), (.14, .05, .14), rd=.012); v.lathe((x, 2.35, -.15), [(.10, 0), (.15, .05), (.15, .09), (.11, .13), (.17, .20), (.17, .26), (0, .26)], k=.006)
        for y in np.arange(.50, 2.25, .22): rosette(v, (x, y + .09, -.045), (0, 0, 1), .078, petals=8, h=.020); 
        for y in np.arange(.50, 2.36, .22): v.box((x, y - .02, -.055), (.118, .010, .012), rd=.004)
        for dx in (-.11, .11): b = np.arange(.42, 2.32, .034); v.balls(np.stack([0 * b + x + dx, b, 0 * b - .052], 1), .0135, .002)
    def arch(r, ry, z, w, t, **k): P = np.stack([np.cos(a) * r, 2.62 + np.sin(a) * ry, 0 * a + z], 1); v.stroke(P, w, t, (0, 0, 1), k=.006, **k); return P
    arch(.80, 1.10, -.16, .105, .07, sq=.3); arch(.70, .99, -.13, .020, .03); arch(.905, 1.215, -.13, .020, .03); P = arch(.80, 1.10, -.085, .006, .006); R_ = resample(P, .135)
    for i, p in enumerate(R_[1:-1]): t = unit(np.array([p[0] / .80, (p[1] - 2.62) / 1.10, 0])); snail(v, p + (0, 0, .0), .060, (0, 0, 1), t * (1 if i % 2 else -1), flip=1 if p[0] > 0 else -1, h=.35, k=.006)
    for i, t in enumerate(np.radians(np.arange(5, 176, 8.0))):                                       # flame leaves round the arch
        d = unit(np.array([math.cos(t) * .9, math.sin(t), 0])); p = np.array([math.cos(t) * .925, 2.62 + math.sin(t) * 1.235, -.17]); s = 1 if p[0] > 0 else -1; q = np.array([-d[1], d[0], 0]) * s; Q = spline([p, p + d * .085 - q * .012, p + d * .150 + q * .035], 10); Q[:, 0] = np.clip(Q[:, 0], -.985, .985); Q[:, 1] = np.minimum(Q[:, 1], 3.99); lock(v, Q, .060, .040, k=.006, strands=2, taper=(.9, 1, .7, .1))
    K = Vol((-.34, 3.36, -.35), (.34, 4.01, .30), h); L = Loc(K, (0, 3.70, -.14), np.eye(3), .165); simha(L, jaw=False); v.add(K.squash(.8, -.22), k=.01)
    for s in (1, -1):                                                                             # creeper in the spandrels
        P = spline([(s * .93, 3.02, zb + .01), (s * .955, 3.4, zb + .01), (s * .86, 3.72, zb + .01), (s * .60, 3.93, zb + .01)], 24); scroll(v, P, .016, k=.005, every=5, curl=.055, side=s)
    nb = [(math.sin(t) * .40, math.cos(t) * .46, 0) for t in np.linspace(0, 2 * pi, 80)]; hd = None
    # the man
    G = F_.squash(.62, 0.); sc = 1.62; cx = -.02; K_ = np.eye(3); K_[2, 1] = -.045; M = np.column_stack([K_, [cx, .40, -.075 + .045 * 1.6]]); v.put(G, M, sc, k=.006)
    # lotus footing
    v.box((0, .07, -.02), (.98, .07, .38), rd=.02); v.box((0, .30, -.03), (.94, .045, .36), rd=.015); v.field(lambda X, Y, Z: np.maximum(np.maximum(np.abs(X) - .90, np.abs(Z + .03) - .31), np.abs(Y - .20) - .10), (-1, .05, -.4), (1, .35, .42), .01); v.push(lambda X, Y, Z: petal_box(X, (Y - .14) / .125, Z + .03, .90, .31, .125) * 1.3, (-1, .14, -.05), (1, .262, .42)); b = np.arange(-.93, .94, .046); v.balls(np.stack([b, 0 * b + .30, 0 * b + .33], 1), .018, .002)
    v.box((0, .365, -.05), (.92, .035, .31), rd=.02); return v


def finish(v): v.weather(.0016, 10, 5, 31, chip=.012, chipf=2.4, chipt=.31); return v


if __name__ == '__main__': import sys; sys.argv[3:] = sys.argv[3:]; run.main(figure if 'fig=1' in sys.argv else sculpt, finish, ((0, 3), (38, 8)))
