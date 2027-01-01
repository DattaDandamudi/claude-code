"""elephant_guard: a caparisoned stone elephant on a lotus plinth, trunk curled to its foot. 1.8 x 2.4 x 3 m, facing +Z."""
from orn import *
P0 = .27                                         # top of the plinth


def sculpt(h=.012):
    v = Vol((-.90, 0, -1.5), (.90, 2.42, 1.5), h); y0 = P0; X = lambda s, p: np.array([s * p[0], p[1], p[2]])
    # ---- masses
    v.ell((0, 1.36, -.42), (.56, .56, .80), .1); v.ell((0, 1.43, -.93), (.47, .50, .42), .16); v.ell((0, 1.40, .18), (.49, .57, .45), .16); v.ell((0, 1.18, -.38), (.52, .47, .66), .12); v.ell((0, 1.70, .42), (.32, .38, .40), .16)
    for s in (1, -1):
        fz = .36 + .07 * s                                                                     # one foreleg half a step ahead
        v.stroke(spline([X(s, (.30, 1.42, .24)), X(s, (.33, 1.10, .30)), X(s, (.33, .80, fz)), X(s, (.32, .54, fz)), X(s, (.32, y0 + .10, fz + .01))], 24), np.interp(np.linspace(0, 1, 25), [0, .3, .55, .8, 1], [.25, .22, .175, .160, .172]), k=.10)
        hz = -.98 - .06 * s
        v.stroke(spline([X(s, (.25, 1.48, -.88)), X(s, (.31, 1.12, -.86)), X(s, (.33, .84, hz + .10)), X(s, (.33, .58, hz - .02)), X(s, (.33, y0 + .10, hz + .02))], 24), np.interp(np.linspace(0, 1, 25), [0, .3, .52, .75, 1], [.30, .27, .195, .160, .172]), k=.10)
        for z, a in ((fz + .01, .182), (hz + .02, .182)):
            c = X(s, (.32, 0, z)); v.lathe((c[0], y0 - .01, z), [(a * 1.04, 0), (a * 1.06, .05), (a * .98, .13), (a * .86, .20)], k=.03)
            for t in (-50, -25, 0, 25, 50): t = math.radians(t); d = np.array([math.sin(t), 0, math.cos(t)]); v.ell(np.array([c[0], y0 + .055, z]) + d * a * 1.0, (.036, .046, .026), .006, R=frame(d))
            for yy in (.30, .335, .37): pass
    # ---- head: two domes, a full brow, hollow temples
    H = np.array([0, 1.80, .86])
    for s in (1, -1):
        v.ell(H + X(s, (.125, .235, -.03)), (.200, .215, .235), .07); v.ell(H + X(s, (.185, -.17, .06)), (.165, .26, .22), .09); v.ell(H + X(s, (.13, -.33, .16)), (.13, .15, .16), .06)
    v.ell(H + (0, .04, .10), (.285, .31, .255), .07); v.ell(H + (0, .02, -.12), (.33, .36, .28), .12)
    tr = spline([(0, 1.80, 1.02, .20), (0, 1.56, 1.13, .192), (0, 1.28, 1.235, .160), (0, .98, 1.285, .133), (0, .70, 1.30, .112), (0, .49, 1.27, .096), (0, .385, 1.165, .084), (0, .42, 1.045, .074), (0, .525, 1.005, .063), (0, .60, 1.055, .052)], 60)
    v.stroke(tr[:, :3], tr[:, 3], tr[:, 3] * 1.02, (0, .3, 1), k=.05)
    v.blur(.017)
    S = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(tr[:, :3], axis=0), axis=1))])                                   # trunk rings, on the outer curve only
    for q in np.arange(.38, S[-1] - .06, .047):
        c = np.array([np.interp(q, S, tr[:, a]) for a in range(4)]); T = unit(np.array([np.interp(q + .01, S, tr[:, a]) - c[a] for a in range(3)])); f = -unit(np.cross([1., 0, 0], T)); r = c[3]
        a = np.radians(np.linspace(-105, 105, 25)); d = .0085 * np.cos(np.radians(np.linspace(-80, 80, 25))) ** .6; v.stroke(c[:3] + (np.sin(a) * r)[:, None] * np.array([1., 0, 0]) + (np.cos(a) * r)[:, None] * f, d, d, k=.014, op=CUT)
    for s in (1, -1):                                                                              # tusks with bronze-style rings, mouth, eyes
        tk = spline([X(s, (.125, 1.42, 1.08, )), X(s, (.195, 1.28, 1.20)), X(s, (.255, 1.205, 1.335)), X(s, (.280, 1.235, 1.445)), X(s, (.268, 1.325, 1.480))], 24); v.stroke(tk, np.interp(np.linspace(0, 1, len(tk)), [0, .6, 1], [.056, .044, .013]), k=.018); v.stroke(ring(tk[9], .053, tilt=frame(np.cross(unit(tk[10] - tk[8]), [1, 0, 0]), unit(tk[10] - tk[8]))), .012, k=.004)
        v.stroke(spline([X(s, (.075, 1.36, 1.10)), X(s, (.16, 1.33, 1.02)), X(s, (.24, 1.40, .93))], 12), np.linspace(.03, .012, 13), .02, k=.03, op=CUT)                              # lip line
        v.stroke(spline([X(s, (0, 1.24, 1.02)), X(s, (.085, 1.30, .98)), X(s, (.17, 1.42, .90))], 12), np.linspace(.075, .05, 13), k=.05)                                       # lower jaw
        e = v.cling([X(s, (.285, 1.70, 1.03))])[0]; n = v.normal(e, 6)[0]; R = frame(n, (0, 1, 0)); tilt = R @ rot((0, 0, 1), s * -14)
        v.ell(e + n * .006, (.066, .036, .020), .022, op=CUT, R=tilt); v.ell(e - n * .020, (.043, .026, .030), .003, R=tilt)
        u = np.linspace(-1, 1, 17); 
        for sg, up in ((1, .029), (-1, .021)):
            q = e + (tilt @ np.stack([u * .060, sg * up * (1 - np.abs(u) ** 2.2) + .004, .0 * u], 1).T).T; q = v.cling(q); v.stroke(q + v.normal(q, 4) * .003, .0085, .0105, v.normal(q, 4), k=.005)
        q = e + (tilt @ np.stack([u * .080, .054 * (1 - np.abs(u) ** 2) + .012, 0 * u], 1).T).T; q = v.cling(q); v.stroke(q, .011, k=.016)                                       # brow fold
        # ear: a broad leaf, front edge rolled, lower lobe pointed
        E = np.array([X(s, (.285, 1.79, .80))])[0]; R = frame(np.array([s * .90, .05, .52]), (0, 1, 0)); R = R @ rot((0, 0, 1), -6 * s)
        pts = spline([(.03, .25), (-.12, .345), (-.32, .335), (-.475, .20), (-.52, .00), (-.455, -.22), (-.315, -.43), (-.20, -.545), (-.115, -.47), (-.045, -.25), (.03, -.08), (.03, .25)], 72)[:-1] * [-s, 1]
        v.extrude(E, pts, .026, R, rd=.02, k=.035); v.stroke((E + (R @ np.column_stack([pts, np.full(len(pts), .018)]).T).T)[2:44], .020, k=.012)
        def fold(X, Y, Z, R=R, E=E, s=s):
            x, y, z = X - E[0], Y - E[1], Z - E[2]; u = -(x * R[0, 0] + y * R[1, 0] + z * R[2, 0]) * s; w = x * R[0, 1] + y * R[1, 1] + z * R[2, 1]; d = x * R[0, 2] + y * R[1, 2] + z * R[2, 2]; r = np.hypot(u - .06, w - .02); a = np.arctan2(w - .02, -(u - .06)); return ss(.05, .0, np.abs(d)) * ss(.12, .24, r) * ss(.50, .40, r) * .010 * np.sin(a * 9 + 1.2 * np.sin(r * 14))
        lo, hi = E - .62, E + .62; lo[0], hi[0] = (.30, .9) if s > 0 else (-.9, -.30); v.push(fold, lo, hi)
    tl = spline([(0, 1.66, -1.30, .055), (0, 1.52, -1.405, .05), (.02, 1.20, -1.40, .036), (.05, .92, -1.36, .028), (.06, .80, -1.35, .030)], 30); v.stroke(tl[:, :3], tl[:, 3], k=.03); lock(v, spline([(.06, .84, -1.35), (.07, .74, -1.37), (.06, .60, -1.36)], 12), .05, .045, (0, 0, -1), k=.01, taper=(.6, 1.2, 1, .2))
    v.crisp(.03, .25)
    # ---- caparison
    B = v.D.copy(); th = lambda X, Y: np.arctan2(X, Y - 1.05); G = lambda X, Y: th(X, Y) * .60
    z0, z1, g1 = -.98, .10, .60 * 1.66
    def cloth(X, Y, Z):
        g = np.abs(G(X, Y)); m = np.minimum(np.minimum(Z - z0, z1 - Z), g1 - g + .018 * np.abs(np.sin(Z * 22))); base = .020 * ss(0, .012, m); b = lambda c, w: ss(w, w * .55, np.abs(m - c)); o = .010 * b(.016, .012) + .006 * b(.115, .008) + .006 * b(.150, .008)
        t = (Z + G(X, Y) * 0) ; per = .062; e = np.where(np.minimum(Z - z0, z1 - Z) < g1 - g, G(X, Y), Z); o = o + .011 * np.sqrt(np.clip(1 - ((((e / per) % 1) - .5) / .43) ** 2 - ((m - .066) / .030) ** 2, 0, 1))                       # border of round flowers
        a, b2 = (Z / .118), (G(X, Y) / .118); p, q = a + b2, a - b2; fx, fy = (p % 1) - .5, (q % 1) - .5; inner = ss(.17, .185, m); lat = np.maximum(ss(.10, .045, .5 - np.abs(fx)), ss(.10, .045, .5 - np.abs(fy))); r = np.hypot(fx, fy); an = np.arctan2(fy, fx); pet = np.sqrt(np.clip(1 - (r / (.30 * (.72 + .28 * np.abs(np.cos(2 * an))))) ** 2, 0, 1)) - .8 * ss(.10, .07, r) + 1.0 * np.sqrt(np.clip(1 - (r / .065) ** 2, 0, 1))
        return base + o + inner * (.007 * lat + .009 * pet)
    M = lambda X, Y, Z: cloth(X, Y, Z) * (Y > .93) * ss(.0, .05, .72 - np.hypot(X * 0 + np.abs(X) - .28, 0) * 0)
    v.push(lambda X, Y, Z: cloth(X, Y, Z) * (Y > .95), (-.8, .9, z0 - .02), (.8, 2.3, z1 + .02))
    for s in (1, -1):                                                                              # fringe of tassels along the hem
        a = s * g1 / .60; zz = np.arange(z0 + .05, z1 - .02, .078); C = np.stack([0 * zz + math.sin(a) * .62, 0 * zz + 1.05 + math.cos(a) * .62, zz], 1); C = v.cling(C)
        for c in C: tassel(v, c + (s * .006, -.012, 0), .085, .021)
    for zc in (.17, -1.06): pass
    a = np.linspace(-pi, pi, 160)
    # breast band and neck garland with bells
    def loop(zf, yc, rx, ry): P = np.stack([np.sin(a) * rx, yc + np.cos(a) * ry, zf(np.cos(a))], 1); return v.cling(P, 10)
    nb = loop(lambda c: .50 + .10 * -c * 1.0 + 0 * c, 1.52, .42, .50); nb = nb[np.abs(np.degrees(a)) > 28]; v.drape(nb, .030, .014, .004, sq=.35); beads(v, nb + 0, .0135)
    low = nb[np.argsort(nb[:, 1])]; P = nb[(nb[:, 1] < 1.62)]; Q = resample(P, .098)
    for q in Q: n = v.normal(q, 4)[0]; bell(v, q + n * .020 + (0, -.022, 0), .030)
    cr = loop(lambda c: -1.02 - .16 * -c * -1.0, 1.34, .5, .52)
    # head ornament: a jewelled frontlet running from the crown to the trunk, side strands to the ears
    path = v.cling(spline([(0, 2.10, .98), (0, 1.98, 1.10), (0, 1.80, 1.17), (0, 1.62, 1.23), (0, 1.46, 1.28)], 40), 10); v.drape(path, np.interp(np.linspace(0, 1, 9), [0, .3, .7, 1], [.075, .115, .075, .02]), .014, .006, sq=.3)
    for sg in (1, -1):
        e = path + np.interp(np.linspace(0, 1, len(path)), [0, .3, .7, 1], [.070, .108, .070, .012])[:, None] * np.array([sg, 0, 0]); beads(v, e, .0115)
        st = spline([(sg * .05, 2.12, .97), (sg * .17, 1.99, 1.05), (sg * .27, 1.88, .96), (sg * .315, 1.86, .86)], 24); beads(v, st, .015); 
        q = v.cling(st, 10); pendants(v, q[6:20], .046, .055, .016)
    for y, r in ((1.93, .055), (1.79, .043), (1.67, .032), (1.57, .023)): p = v.cling([(0, y, 1.3)], 14)[0]; rosette(v, p, v.normal(p, 5)[0], r)
    v.lathe((0, 2.10, .80), [(.085, 0), (.09, .03), (.07, .05), (.075, .075), (.055, .12), (.03, .15), (.022, .19), (0, .205)], k=.02); v.stroke(ring((0, 2.165, .80), .078), .009, k=.003)
    for s in (1, -1):                                                                              # anklets
        for z, yy, r in ((.37 + .07 * s, .50, .160), (-.99 - .06 * s, .50, .160)):
            c = X(s, (.325, yy, z)); q = v.cling(ring(c, r), 10); v.drape(q, .020, .012, .004, sq=.35); beads(v, q + (0, .031, 0), .010); beads(v, q - (0, .031, 0), .010)
    moulding(v, (0, 0, .0), .74, 1.36, [(.055, .05, 'flat'), (.05, .015, 'torus'), (.105, .0, 'lotus'), (.06, .045, 'flat')], k=.006)
    return v


def finish(v): v.weather(.0016, 11, 5, 3, chip=.010, chipf=2.6, chipt=.30); return v


if __name__ == '__main__': import run; run.main(sculpt, finish, ((0, 5), (35, 14), (90, 5), (150, 20)))
