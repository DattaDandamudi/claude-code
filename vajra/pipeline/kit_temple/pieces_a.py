"""Hall members: pillars, brackets, beams, ceiling, roof slab, floors."""
from tk import *
from parts import *
import sdf
rs = np.random.default_rng

def pillar_square():
    """Vijayanagara composite pier: moulded foot, three carved cubes parted by octagonal and sixteen-sided shafts with nagabandha stops, cushion, lotus and abacus."""
    g = Geo(); m = GRAN
    p = Prof(.45, 0, m).to(.45, .10).to(.43, .115).to(.43, .16).ogee(.345, .30, 7, trim=PETAL).to(.345, .325).to(.37, .33).to(.37, .365).to(.33, .375).to(.0, .375); g.put(square(p, .33, uq=.5))
    H = .30
    def cube(y0, y1, tile, h=H, relief=True):
        c = Geo(); w = h - .05; e = .035; p = Prof(h - .09, y0, m).to(h, y0).to(h, y0 + .045).to(h - .014, y0 + .05).to(h - .014, y1 - .05).to(h, y1 - .045).to(h, y1).to(h - .09, y1); c.put(square(p, h, cc=.014))
        for k in range(4):
            if relief and fine(1):
                f = Geo(); s = y1 - y0 - .14; ww = 2 * h - .11; pr = Prof(.018, 0, m).to(.018, .022).to(.0, .022).to(-.008, .010).to(-.010, .0); f.put(sweep(pr, [(ww / 2, 0, 0), (ww / 2, s, 0), (-ww / 2, s, 0), (-ww / 2, 0, 0)][::1], up=(0, 0, 1), closed=True, bev=.004, cc=0, tol=.004)); f.put(tilepatch(-ww / 2 + .004, ww / 2 - .004, .004, s - .004, .004, m, DIAPER if tile == LOTUS and fine(0) else tile)); (tile == LOTUS and fine(0)) and f.put(rosette(.166, .040, m, 12), T(0, s / 2, .003)); c.put(f, R('y', k * pi / 2) @ T(0, y0 + .07, h - .014))
            elif relief: c.put(tilepatch(-h + .02, h - .02, y0 + .05, y1 - .05, h + .001, m, tile), R('y', k * pi / 2))
        return c
    def stops(y, up, r8=.262, h=.09): # nagabandha: the leaf stops that carry the square into the octagon
        s = Geo(); d = 1 if up else -1; k = H - .02; t = r8 * tan(pi / 8)
        for q in range(4):
            a, b, c_, e = np.array([(k, y, t), (k, y, k), (t, y, k), (r8 * .7071 + .002, y + d * h * 1.7, r8 * .7071 + .002)]); a2, c2 = np.array([(r8 - .040, y, t), (t, y, r8 - .040)]); V = np.array([a, b, e, b, c_, e, a2, a, e, c_, c2, e]); tr = np.array([(0, 2, 1), (3, 5, 4), (6, 8, 7), (9, 11, 10)]); tr = tr if up else tr[:, ::-1]; s.put(Geo().add(V, tr, boxuv(V, tr), m, .5, 30.), R('y', q * pi / 2))
        return s
    g.put(cube(.375, 1.20, NICHE)); o8 = lambda y0, y1: lathe(rings(Prof(.262, y0, m).to(.262, y0 + .16), .12, 3).to(.262, y1 - .28).to(.276, y1 - .275).to(.276, y1 - .16, trim=DIAM).to(.262, y1 - .155).to(.262, y1), 8, phase=pi / 8, inr=True, keepn=True, sm=30, uq=.5, bev=.005)
    g.put(o8(1.20, 1.92)); g.put(cube(1.92, 2.42, LOTUS)); r16 = .255
    p = Prof(r16, 2.42, m).to(r16, 2.52); p.to(r16 + .018, 2.525).to(r16 + .018, 2.60, trim=ROPE).to(r16, 2.605).to(r16, 2.70); p.arc(r16 + .002, 2.95, .0, 1, trim=CREEP).to(r16, 3.0).to(r16 + .018, 3.005).to(r16 + .018, 3.08, trim=BEADS).to(r16, 3.085).to(r16, 3.17); g.put(lathe(p, 16, inr=True, keepn=Q.lod < 2, sm=28 if Q.lod == 0 else 50, uq=.5, bev=.005))
    g.put(cube(3.17, 3.62, DIAPER))
    for y, u in ((1.20, True), (1.92, False), (2.42, True), (3.17, False)):
        if fine(1): g.put(stops(y, u))
    p = Prof(.25, 3.62, m).to(.25, 3.66).to(.285, 3.665).to(.285, 3.70, trim=BEADS).to(.24, 3.705).to(.235, 3.76); p.arc(.27, 3.98, .75, 9).to(.245, 3.985).to(.245, 4.02).to(.27, 4.03); g.put(lathe(p, 32, sm=45, uq=.5))
    # padma under the abacus: real petals
    cv = [(.262, 4.03), (.30, 4.10), (.40, 4.18), (.43, 4.22)]; g.put(lathe(Prof(.262, 4.03, m).to(.29, 4.10).to(.37, 4.17).to(.39, 4.235).to(.2, 4.235), 24, sm=45))
    if fine(0): g.put(petals(cv, [i * 2 * pi * .35 / 16 for i in range(16)], ring_place(.35), .138, m, bulge=.20, lip=.012, nu=4, nv=5))
    p = Prof(.20, 4.235, m).to(.38, 4.235).to(.40, 4.25).to(.45, 4.30).to(.45, 4.40, trim=SPETAL).to(.45, 4.42).to(.40, 4.43).to(.40, 4.50).to(0, 4.50); g.put(square(p, .4, uq=.25)); return g

def pillar_turned():
    """Late Chalukya lathe-turned pillar in schist: knife-edge rings, bell, pot and disc."""
    g = Geo(); m = SCH
    p = Prof(.45, 0, m).to(.45, .13).to(.42, .15).to(.42, .20).ogee(.36, .30, 5, trim=SPETAL).to(.36, .33).to(.385, .34).to(.385, .39).to(.33, .40).to(.33, .95).to(.345, .955).to(.345, 1.0).to(.24, 1.0); g.put(square(p, .34, uq=.5))
    for k in range(4):
        if fine(1): f = Geo(); f.put(sweep(Prof(.016, 0, m).to(.016, .02).to(0, .02).to(-.01, .006).to(-.012, 0), [(.27, 0, 0), (.27, .47, 0), (-.27, .47, 0), (-.27, 0, 0)], up=(0, 0, 1), closed=True, bev=.004, cc=0, tol=.004)); f.put(tilepatch(-.265, .265, .004, .466, .004, m, LOTUS)); g.put(f, R('y', k * pi / 2) @ T(0, .43, .33))
        else: g.put(tilepatch(-.3, .3, .42, .93, .331, m, LOTUS), R('y', k * pi / 2))
    p = Prof(.335, 1.0, m).to(.335, 1.03).arc(.315, 1.10, .5, 4).to(.29, 1.105); p = rings(p, .10, 3); p.to(.285, 1.21).arc(.255, 1.62, -.10, 8, trim=None).to(.275, 1.625).to(.275, 1.70, trim=BEADS).to(.25, 1.705)
    p = rings(p, .08, 3).to(.245, 1.79).to(.31, 1.815).to(.325, 1.83).to(.31, 1.845).to(.25, 1.87) # knife ring
    p.to(.245, 1.89).arc(.225, 2.32, .06, 6, trim=CREEP).to(.24, 2.33); p = rings(p, .09, 3); p.to(.235, 2.43).to(.30, 2.455).to(.312, 2.468).to(.30, 2.481).to(.235, 2.51)
    p.arc(.30, 2.80, -.28, 8).to(.318, 2.81).to(.318, 2.86, trim=DIAM).to(.29, 2.865).to(.25, 2.89) # bell mouth
    p.to(.235, 2.93); p.to(.35, 2.965).to(.365, 2.98).to(.35, 2.995).to(.235, 3.03).to(.225, 3.05); p.arc(.225, 3.36, .55, 12).to(.205, 3.37); p = rings(p, .06, 2).to(.205, 3.45).to(.26, 3.47).to(.26, 3.50).to(.21, 3.51).to(.205, 3.55)
    p.arc(.38, 3.70, -.32, 6).to(.43, 3.725).to(.445, 3.745).to(.43, 3.765).to(.40, 3.775).arc(.26, 3.88, .3, 6).to(.25, 3.90).to(.25, 3.94, trim=ROPE).to(.27, 3.95).arc(.41, 4.12, -.25, 6, trim=PETAL).to(.41, 4.15).to(.30, 4.15); g.put(lathe(p, 36, sm=36, uq=.5, bev=.005, tol=.012))
    p = Prof(.25, 4.15, m).to(.41, 4.15).to(.45, 4.19).to(.45, 4.33, trim=CREEP).to(.42, 4.345).to(.42, 4.39).to(.45, 4.40).to(.45, 4.50).to(0, 4.50); g.put(square(p, .4)); return g

def clay_yali():
    c = sdf.Clay((-.68, .18, -.35), (.68, 4.12, .92), .0095); E, K, U = c.ell, c.cap, c.tube
    # crouching elephant under the beast
    E((0, .80, .22), (.34, .34, .36), .08); E((0, .98, .40), (.25, .22, .24), .08); E((.13, 1.08, .50), (.12, .11, .12), .05); K((.27, .75, .30), (.30, .36, .42), .13, .11, .06); K((.30, .36, .42), (.30, .26, .50), .115, .12, .03); U([(0, .98, .58), (0, .78, .72), (0, .56, .76), (0, .40, .70), (.0, .30, .74), (0, .32, .84)], [.13, .11, .09, .075, .06, .045], .05, mirror=False)
    for y, z in ((.90, .685), (.80, .755), (.70, .785), (.60, .80), (.50, .785)): c.tube([(-.09, y, z - .03), (0, y - .012, z), (.09, y, z - .03)], .010, .012, mirror=False)
    U([(.12, .84, .58), (.17, .70, .72), (.18, .66, .84)], [.045, .036, .012], .015); E((.31, .92, .22), (.07, .25, .20), .02, rot=tk_rot(0, .35, 0)); E((.365, .92, .25), (.022, .18, .13), .03, op='-', rot=tk_rot(0, .35, 0)); E((.155, .99, .625), (.034, .030, .024), .006); U([(.10, 1.03, .625), (.155, 1.035, .65), (.21, 1.01, .60)], .013, .008)
    U([(-.20, 1.13, .50), (0, 1.18, .62), (.20, 1.13, .50)], .018, .008, mirror=False)
    # rearing body
    E((0, 1.64, .12), (.29, .29, .30), .08); E((0, 2.05, .18), (.215, .36, .225), .10); E((0, 2.50, .26), (.29, .33, .29), .10); E((.20, 2.60, .24), (.17, .23, .20), .07)
    K((.17, 1.62, .18), (.27, 1.52, .55), .185, .125, .07); K((.27, 1.52, .55), (.25, 1.22, .36), .115, .072, .05); K((.25, 1.22, .36), (.25, 1.17, .55), .075, .088, .04)
    for q in (-1, 0, 1): K((.25 + q * .055, 1.17, .58), (.25 + q * .062, 1.145, .67), .038, .032, .012); K((.25 + q * .062, 1.155, .69), (.25 + q * .062, 1.115, .73), .014, .004, .006)
    K((.24, 2.62, .32), (.34, 2.38, .56), .15, .11, .06); K((.34, 2.38, .56), (.24, 2.62, .74), .105, .078, .04); K((.24, 2.62, .74), (.22, 2.60, .82), .078, .072, .03)
    for q in (-1, 0, 1): K((.22 + q * .048, 2.58, .85), (.22 + q * .05, 2.51, .875), .034, .028, .01); K((.22 + q * .05, 2.50, .88), (.22 + q * .05, 2.455, .87), .012, .004, .005)
    # neck, skull, open jaws
    E((0, 2.84, .24), (.275, .29, .27), .09); E((0, 3.22, .36), (.24, .235, .25), .06); K((0, 3.17, .50), (0, 3.13, .72), .155, .125, .05, mirror=False); E((.075, 3.115, .77), (.085, .075, .085), .03); E((0, 3.20, .80), (.062, .048, .058), .02, mirror=False); K((0, 2.93, .42), (0, 2.875, .66), .12, .085, .04, mirror=False)
    c.box((0, 2.99, .74), (.105, .050, .22), .04, .02, op='-', mirror=False, rot=tk_rot(-.10, 0, 0)); K((0, 2.945, .56), (0, 2.93, .76), .052, .038, .012, mirror=False)
    for x, z in ((.035, .835), (.085, .81), (.112, .75), (.118, .69), (.12, .63)): K((x, 3.045, z), (x, 3.008, z), .017, .013, .003); K((x * .95, 2.93, z - .09), (x * .95, 2.965, z - .09), .015, .011, .003)
    K((.098, 3.05, .80), (.112, 2.935, .825), .026, .006, .006); K((.085, 2.92, .70), (.095, 3.01, .725), .02, .005, .005); E((.03, 3.215, .85), (.017, .013, .02), .006, op='-')
    E((.128, 3.285, .575), .064, .010); E((.140, 3.287, .612), .030, .006); U([(.05, 3.245, .625), (.09, 3.345, .625), (.17, 3.365, .575), (.215, 3.30, .50), (.17, 3.225, .56), (.09, 3.215, .615)], .017, .008)
    U([(.02, 3.31, .66), (.07, 3.41, .64), (.17, 3.45, .55), (.27, 3.43, .42), (.33, 3.52, .32), (.30, 3.60, .28)], [.028, .036, .036, .034, .026, .008], .012); K((.21, 3.37, .30), (.33, 3.52, .16), .085, .015, .02); U([(0, 3.36, .60), (0, 3.52, .52), (0, 3.68, .38), (0, 3.80, .22)], [.03, .055, .07, .06], .02, mirror=False)
    for i in range(5): U([(.03, 3.215 - .0 * i, .70 - .022 * i), (.10, 3.205 - .01 * i, .72 - .03 * i), (.155, 3.13, .68 - .03 * i)], .0085, .006)
    # mane: rings of snail curls
    for r, y0, n, sz, z0 in ((.30, 3.17, 7, .072, .30), (.345, 3.06, 8, .076, .20), (.355, 2.90, 8, .078, .12)):
        for i in range(n):
            a = -1.15 + 2.45 * i / (n - 1); x, y = r * cos(a), y0 + r * sin(a) * .95; z = z0 + (.03 if i % 2 else 0) - .10 * max(0, -sin(a))
            if x > .03: E((x * .93, y, z), (sz * .95, sz * .95, .06), .02); c.curl((x, y, z + .035), sz, (x * .8, .1, 1), (0, 1, 0), thick=.30, k=.006, flip=1)
    for j, (y, r) in enumerate(((2.76, .262), (2.70, .29), (2.62, .312))): P = [(r * sin(a), y - .06 * cos(a) - .02 * j, .24 + r * cos(a) * .98) for a in np.linspace(-1.45, 1.45, 25 + 2 * j)]; c.beads(P, .0195 + .002 * j, mirror=False)
    chest = lambda a, y: (.30 * sin(a) * max(.05, 1 - ((y - 2.5) / .40) ** 2) ** .5, y, .26 + .30 * cos(a) * max(.05, 1 - ((y - 2.5) / .40) ** 2) ** .5)
    for j, (y, n, w) in enumerate(((2.30, 5, .052), (2.41, 6, .056), (2.52, 7, .056), (2.61, 6, .05))): # overlapping flame locks of the mane down the breast
        for i in range(n):
            a = (i - (n - 1) / 2) * .34; x, y_, z = chest(a, y); r = lambda k, dz: (x * k, 0, .26 + (z - .26) * k + dz)
            U([(x * .96, y + .07, z - .01), (x * 1.03, y + .01, z + .012), (x * 1.06 + .012 * np.sign(x), y - .06, z + .012), (x * 1.05 + .03 * np.sign(x), y - .105, z + .022)], [w * .9, w * .85, w * .5, .006], .006, mirror=False)
    U([(.245 * sin(a), 1.90 - .03 * cos(a), .165 + .25 * cos(a)) for a in np.linspace(-1.9, 1.9, 24)], .024, .006, mirror=False); c.beads([(.255 * sin(a), 1.855 - .03 * cos(a), .165 + .258 * cos(a)) for a in np.linspace(-1.9, 1.9, 34)], .017, mirror=False)
    for q in range(5): E((0, 2.10 - .05 * q, .405), (.10, .020, .016), .012, mirror=False) # belly folds
    for cn, r, nn, u in (((.355, 1.60, .40), .085, (1, .1, .35), (0, 1, 0)), ((.345, 2.63, .28), .075, (1, .2, .3), (0, 1, 0)), ((.27, 1.35, .47), .045, (1, 0, .3), (0, -1, 0))): c.curl(cn, r, nn, u, turns=1.6, thick=.26, k=.012)
    for q in range(4): U([(.33 - .01 * q, 1.52 - .05 * q, .30 - .03 * q), (.32 - .012 * q, 1.44 - .05 * q, .22 - .04 * q), (.27 - .012 * q, 1.40 - .045 * q, .12 - .03 * q)], [.022, .022, .004], .010)
    for q in range(3): U([(.36, 2.33 + .05 * q, .50 - .04 * q), (.40, 2.27 + .05 * q, .42 - .05 * q), (.40, 2.20 + .06 * q, .33 - .05 * q)], [.03, .026, .004], .012)
    U(spl([(.17, 1.62, -.06), (.42, 1.58, -.02), (.53, 1.82, .02), (.45, 2.10, .03), (.52, 2.34, .03), (.62, 2.28, .04), (.57, 2.16, .06), (.52, 2.22, .06)], 26), np.interp(np.linspace(0, 1, 26), [0, .5, .72, .85, 1], [.055, .042, .036, .055, .02]), .02, mirror=False); U([(.27, 2.62, .20), (.44, 2.72, .06), (.47, 2.95, .0)], [.03, .05, .01], .03)
    # carved locks between the curls: shallow radial grooves
    return c
def spl(P, n):
    from scipy.interpolate import CubicSpline
    P = np.asarray(P, float); t = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]); return CubicSpline(t, P)(np.linspace(0, t[-1], n))
def tk_rot(x, y, z): return (R('x', x) @ R('y', y) @ R('z', z))[:3, :3]
def pillar_yali():
    """Vyala pillar: a lion-beast rears from a crouching elephant against a square pier."""
    g = Geo(); m = GRAN; zc = -.42
    p = Prof(0, 0, m).to(0, .10).to(-.02, .115).to(-.02, .16).ogee(-.10, .235, 5, trim=SPETAL).to(-.10, .26).to(-.5, .26); g.put(sweep(p, rect(.70, .90), closed=True, uq=.5))
    H = .34; p = Prof(H + .06, .26, m).to(H + .06, .36).to(H, .40).to(H, 1.25, trim=None).to(H + .02, 1.26).to(H + .02, 1.34, trim=BEADS).to(H, 1.35).to(H, 2.35).to(H + .02, 2.36).to(H + .02, 2.44, trim=DIAM).to(H, 2.45).to(H, 3.45).to(H + .02, 3.46).to(H + .02, 3.56, trim=SPETAL).to(H, 3.57).to(H, 3.80).to(0, 3.8); g.put(square(p, H, cc=.02), T(0, 0, zc))
    for y0, y1, t in ((.50, 1.18, LOTUS), (1.42, 2.28, NICHE), (2.52, 3.38, DIAPER)):
        for k in (1, 2, 3): g.put(tilepatch(-H + .05, H - .05, y0, y1, H + .002, m, t), T(0, 0, zc) @ R('y', k * pi / 2))
    p = Prof(-.68, 3.78, m).to(-.27, 3.78).to(-.24, 3.84).to(-.24, 3.90).ogee(-.05, 4.10, 7, trim=PETAL, k=.6).to(0, 4.13).to(0, 4.30, trim=CREEP).to(-.03, 4.32).to(-.03, 4.38).to(0, 4.39).to(0, 4.50).to(-.5, 4.5); g.put(sweep(p, rect(.70, .90), closed=True, uq=.5))
    g.put(quadpatch([(-.20, 4.5, .40), (.20, 4.5, .40), (.20, 4.5, -.40), (-.20, 4.5, -.40)], m))
    g.put(sdf.sculpt(clay_yali, (11500, 2900, 520)[Q.lod], m)); return g

def bracket():
    """Pushpa-potika: cruciform bracket, each arm a curling stem that drops a hanging lotus bud."""
    g = Geo(); m = GRAN; c = Prof(.31, 0, m).to(.31, .07, trim=BEADS).to(.29, .08).to(.29, .5).to(.33, .52).to(.33, .6).to(0, .6); g.put(square(c, .3, uq=.25))
    lo = [(.27, .02), (.34, .03), (.40, .12), (.50, .245), (.62, .325), (.74, .36)] if Q.lod < 2 else [(.27, .02), (.38, .08), (.55, .28), (.74, .36)]; pg = lo + [(1.0, .37), (1.0, .40), (.975, .41), (.975, .47), (1.0, .48), (1.0, .60), (0, .60), (0, .02)]; w = .17
    if Q.lod: pg = lo + [(1.0, .37), (1.0, .60), (0, .60), (0, .02)]
    arm = Geo().put(extrude(pg, 0, w, m, .012, back=False)); arm.put(extrude(pg, 0, w, m, .012, back=False), S(1, 1, -1))
    def vol(z): # stem and volute in relief on the cheek
        P = [(.33, .06, z), (.43, .19, z), (.55, .315, z), (.70, .385, z)]; t = np.linspace(0, 1, 10); a = -1.45 + t * 2 * pi * 1.05; rr = .062 * (1 - .72 * t); P += [(.72 + rr_ * cos(b), .452 + rr_ * sin(b), z) for b, rr_ in zip(a, rr)]; return tube(P, np.linspace(.03, .012, len(P)), m, 5, sm=70)
    for z in (w, -w):
        if fine(0): arm.put(vol(z)); arm.put(tube([(.36, .24, z), (.40, .34, z), (.50, .43, z), (.58, .47, z), (.62, .53, z)], [.012, .022, .026, .02, .006], m, 5, sm=70)); arm.put(tube([(.31, .42, z), (.36, .47, z), (.44, .52, z)], [.03, .024, .008], m, 5, sm=70)); arm.put(tube([(.85, .42, z), (.90, .50, z), (.86, .56, z), (.80, .53, z)], [.012, .02, .016, .006], m, 5, sm=70))
    if fine(1): arm.put(tilepatch(-w + .02, w - .02, .485, .595, 1.0005, m, SPETAL), R('y', pi / 2))
    arm.put(bud(.105, .30, m, n=8, stem=.3), T(.86, .08, 0)); [g.put(arm, R('y', k * pi / 2)) for k in range(4)]; return g

def _beam(L):
    g = Geo(); m = GRAN
    def pr():
        p = Prof(-.26, 0, m).to(.26, 0).to(.26, .085).to(.285, .09).to(.285, .12, trim=None).to(.30, .125).to(.30, .1875 + .125, trim=ROPE if False else None).to(.30, .4575, trim=None).to(.33, .47).to(.35, .49).to(.35, .60).to(-.35, .60).to(-.35, .49).to(-.33, .47).to(-.30, .4575).to(-.30, .125).to(-.285, .12).to(-.285, .09).to(-.26, .085).to(-.26, 0); return p
    def pr2():
        p = Prof(-.26, 0, m).to(.26, 0).to(.26, .06).to(.28, .065).to(.28, .125, trim=BEADS).to(.295, .13); p.to(.295, .445, trim=CREEP).to(.32, .455).to(.35, .485).to(.35, .60).to(-.35, .60).to(-.35, .485).to(-.32, .455).to(-.295, .445).to(-.295, .13, trim=CREEP, flip=True).to(-.28, .125).to(-.28, .065, trim=BEADS, flip=True).to(-.26, .06).to(-.26, 0); return p
    if Q.lod == 2: p = Prof(-.26, 0, m).to(.26, 0).to(.295, .13).to(.295, .445, trim=CREEP).to(.35, .485).to(.35, .60).to(-.35, .60).to(-.35, .485).to(-.295, .445).to(-.295, .13, trim=CREEP, flip=True).to(-.26, 0); p.closed = True; return g.put(sweep(p, [(-L / 2, 0, 0), (L / 2, 0, 0)], caps=(True, True), maxlen=9, tol=.004, uq=.5))
    p = pr2(); p.closed = True; b = sweep(p, [(-L / 2, 0, 0), (L / 2, 0, 0)], caps=(True, True), maxlen=.5, ec=.012, uq=.5)
    rng = rs(int(L * 7)); 
    for s in (-1, 1): # bruised arrises near the bearing ends
        at = np.array([s * L / 2, .6, .35 * (1 if s > 0 else -1)]); nn = unit((s * .9, .5, np.sign(at[2]) * .8)); clip(b, nn, float(nn @ at) - .05, m, at=at, rad=.3, bump=.01, rng=rng)
    g.put(b); n = int(L // 1.5); xs = [(-L / 2 + (i + .5) * L / n) for i in range(n)]
    for x in xs: # lotus bosses on the soffit
        if fine(1): p = Prof(0, .0, m).to(.06, -.035 * 0).to(.10, 0); q = Prof(0, -.045, m).arc(.055, -.03, .3, 3).to(.07, -.012).arc(.16, -.022, -.5, 4).to(.185, 0); g.put(lathe(q, 16, sm=50, mod=lambda th, y, r: r * (1 - .10 * (r > .1) * (1 - np.abs(np.cos(4 * th)) ** .6))), T(x, 0, 0))
    return g
def beam_3(): return _beam(3.)
def beam_6(): return _beam(6.)

def ceiling_lotus():
    """Corbelled lotus ceiling: beam frame, squinch triangles with masks, six rings of cusped coffers stepping up, petalled boss and pendant bud. Faces down."""
    g = Geo(); m = SCH; r0 = 2.56
    # border frame, its soffit at y=0, and squinch panels at y=.05
    fr = Prof(-.30, .05, m).to(-.30, .012).to(-.285, 0).to(-.02, 0, trim=DIAM if False else None).to(0, .015).to(0, .78).to(-.02, .80).to(-3.0, .80); g.put(sweep(fr, rect(3, 3), closed=True, maxlen=1.0, cc=0))
    N = sg(24, 8); a = np.linspace(0, pi / 2, N + 1); L = 2.70 + .02
    for q in range(4):
        c = np.stack([r0 * np.sin(a), 0 * a + .05, r0 * np.cos(a)], 1); sq = np.array([(L * min(1, tan(t)) if t <= pi / 4 else L, .05, L if t <= pi / 4 else L / max(1e-9, tan(t))) for t in a]); V = np.concatenate([c, sq]); n = N + 1; t = np.array([(i, i + n, i + n + 1) for i in range(N)] + [(i, i + n + 1, i + 1) for i in range(N)]); P = V[t]; nn = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])[:, 1]; t = np.where((nn > 0)[:, None], t[:, ::-1], t)
        g.put(Geo().add(V, t, boxuv(V, t), m), R('y', q * pi / 2))
        if fine(1): # quarter lotus fanning out of each corner
            b = Geo(); pl = lambda th0: (lambda s_, o, y: np.stack([2.70 - o * np.cos(th0) - s_ * np.sin(th0), y, 2.70 - o * np.sin(th0) + s_ * np.cos(th0)], 1))
            for i in range(5): b.put(petals([(.14, .045), (.34, .03), (.56, .025)], [0.], pl((i + .5) * pi / 10), .125, m, bulge=.16, lip=.012, nv=4))
            for i in range(4): b.put(petals([(.36, .046), (.50, .042), (.68, .044)], [0.], pl((i + 1) * pi / 10), .12, m, bulge=.10, nv=3))
            g.put(b, R('y', q * pi / 2)); c = lathe(Prof(0, -.035, m).arc(.17, .05, .5, 5), 20, keepn=Q.lod == 0, sm=60, a0=pi, a1=1.5 * pi); g.put(c, R('y', q * pi / 2) @ T(2.7, 0, 2.7))
    # cusped rings: (outer radius, inner radius, soffit y, cusps)
    RR = [(2.60, 2.18, .045, 28), (2.18, 1.78, .16, 24), (1.78, 1.40, .275, 20), (1.40, 1.03, .39, 16), (1.03, .68, .50, 12), (.68, .36, .605, 8)]
    out = .06
    for k, (ro, ri, y, n) in enumerate(RR):
        yt = y + (.12 if k < 5 else .10); per = (6, 4, 0)[Q.lod]; cusp = lambda th: np.abs(np.sin(th * n / 2)); dep = .42 * 2 * pi * ri / n
        # soffit band with a turned lip, then the scalloped riser hollowed like a half shell
        p = Prof(ri + dep * .0, yt + .012, m); p.arc(ri + .01, y + .02, -.28, 3).to(ri + .03, y).to(ri + .10, y).to(ri + .105, y + .012).to(ro - .06, y + .012, trim=(SPETAL if k % 2 else BEADS) if ro - ri > .3 and Q.lod < 2 and k < 5 else None).to(ro - .05, y).to(ro + .01, y).to(ro + .012, y + .02).to(ro + out, y + .02); out = dep + .05
        def mod(th, yy, r, ri=ri, y=y, yt=yt, dep=dep, cusp=cusp): f = np.clip(1 - (r - ri) / .12, 0, 1); hol = .55 + .45 * np.clip((yy - y) / (yt - y), 0, 1); return r + dep * f * (1 - cusp(th) ** .5 * 1.0) * -1 * (-.0) + dep * f * (cusp(th) ** .8) * hol
        g.put(lathe(p, n * per if per else (28, 24, 20, 16, 12, 8)[k], keepn=True, mod=mod if per else None, sm=44, bev=.006, uq=.5, tol=.012))
        if fine(0) and k in (0, 1, 2, 3): # little drops where the cusps meet
            d = lathe(Prof(0, -.075, m).arc(.026, -.035, .4, 3).to(.014, -.02).to(.022, -.008).to(.022, .01), 6, keepn=True, sm=60); [g.put(d, T((ri + .028) * sin(i * 2 * pi / n), y + .004, (ri + .028) * cos(i * 2 * pi / n))) for i in range(n)]
    # crown: petalled boss and hanging bud
    p = Prof(.10, .56, m).to(.12, .60).arc(.40, .705, -.3, 5).to(.42, .72); g.put(lathe(p, 24, sm=50))
    if fine(0):
        for n, (a0, b0, a1, b1), w in ((12, (.15, .60, .37, .665), .155), (10, (.09, .52, .25, .60), .13)): C = 2 * pi * .3; g.put(petals([(a0, b0), ((a0 + a1) / 2, (b0 + b1) / 2 - .012), (a1, b1)], [i * C / n for i in range(n)], ring_place(.3), w * 1.05, m, bulge=.12, lip=.03, nv=4))
    g.put(bud(.115, .46, m, n=10, stem=.30), T(0, .12, 0)); return g

def roof_slab_6():
    """Terrace slab: stone panels over the beams, soffit with a sunk lotus field, lime-concrete top with a slight camber line."""
    g = Geo(); m = GRAN; rng = rs(12); p = Prof(-.32, .06, m).to(-.32, 0).to(0, 0).to(0, .44).to(-.015, .455).to(-.015, .60).to(-3.0, .60); g.put(sweep(p, rect(3, 3), closed=True, maxlen=1.5, cc=.01))
    n = 4; e = 5.36 / n
    if Q.lod == 0:
        for i in range(n):
            for j in range(n): x, z = -2.68 + (i + .5) * e, -2.68 + (j + .5) * e; g.put(box(x - e / 2 + .006, x + e / 2 - .006, .05 + .006 * rng.random(), .3, z - e / 2 + .006, z + e / 2 - .006, m, .014, skip='+y', trim={'-y': LOTUS if (i + j) % 2 else DIAPER}))
    else: V = np.array([(-2.68, .055, -2.68), (2.68, .055, -2.68), (2.68, .055, 2.68), (-2.68, .055, 2.68)], float); g.put(quadpatch(V, m, nu=3, nv=3))
    return g

def _floor(kind):
    g = Geo(); m = GRAN; rng = rs(31 + kind)
    if Q.lod == 2: return g.put(box(-1.5, 1.5, 0, .3, -1.5, 1.5, m))
    S_ = []
    def split(x0, x1, z0, z1, d):
        w, h = x1 - x0, z1 - z0
        if d == 0 or (w * h < 1.1 and rng.random() < .55): S_.append((x0, x1, z0, z1)); return
        t = .36 + .28 * rng.random()
        if w > h * (.8 + .4 * rng.random()): split(x0, x0 + w * t, z0, z1, d - 1); split(x0 + w * t, x1, z0, z1, d - 1)
        else: split(x0, x1, z0, z0 + h * t, d - 1); split(x0, x1, z0 + h * t, z1, d - 1)
    if kind == 1: a = .93; S_ = [(-1.5, -.5 + .1, -1.5, -a), (-.4, .55, -1.5, -a), (.55, 1.5, -1.5, -a), (-1.5, -.6, a, 1.5), (-.6, .45, a, 1.5), (.45, 1.5, a, 1.5), (-1.5, -a, -a, .1), (-1.5, -a, .1, a), (a, 1.5, -a, -.15), (a, 1.5, -.15, a), (-a, a, -a, a)]
    else: split(-1.5, 1.5, -1.5, 1.5, 4 if kind == 0 else 5)
    if Q.lod == 1:
        n = 4; V = np.array([(-1.5 + 3 * i / n, .297, -1.5 + 3 * j / n) for j in range(n + 1) for i in range(n + 1)]); t = np.array([q for j in range(n) for i in range(n) for q in ((j * (n + 1) + i, (j + 1) * (n + 1) + i, (j + 1) * (n + 1) + i + 1), (j * (n + 1) + i, (j + 1) * (n + 1) + i + 1, j * (n + 1) + i + 1))]); g.add(V, t, boxuv(V, t), m); g.put(box(-1.5, 1.5, 0, .29, -1.5, 1.5, m, skip='+y,-y'))
    else: g.put(box(-1.5, 1.5, 0, .262, -1.5, 1.5, m, 0, skip='-y'))
    for i, (x0, x1, z0, z1) in enumerate(S_):
        if Q.lod: continue
        q = .0055; top = .300 - .009 * rng.random() - (.022 if kind == 2 and rng.random() < .22 else 0); f = lambda a, d: a + (q * d if abs(abs(a) - 1.5) > 1e-6 else .002 * d); b = box(f(x0, 1), f(x1, -1), .2, top, f(z0, 1), f(z1, -1), m, .010, off=rng.random(2) * 6, skip='-y', chips=(1 if rng.random() < .6 else 0) + (2 if kind == 2 else 0), rng=rng, chip=.03 if kind < 2 else .06, sub=1)
        if kind == 2 and (x1 - x0) * (z1 - z0) > .5: # cracked slab: split by an irregular plane and let the halves settle
            c = np.array([(x0 + x1) / 2, .3, (z0 + z1) / 2]); a = rng.random() * pi; n1 = unit((cos(a), .10, sin(a))); b2 = b.copy(); clip(b, n1, float(n1 @ c) - .003, m, bump=0); clip(b2, -n1, -float(n1 @ c) - .003, m, bump=0); cen = c; g.put(b, T(*c) @ R('x', .006 * (rng.random() - .5)) @ R('z', .012 * (rng.random() - .5)) @ T(*-c) @ T(0, -.004, 0)); g.put(b2, T(0, -.010, 0)); continue
        if kind == 2 and rng.random() < .25: continue # a lost slab: bedding shows
        g.put(b)
    if kind == 1 and fine(1): # inlaid lotus medallion, worn nearly flush
        z = .2995; k = Geo().put(tilepatch(-.80, .80, -.80, .80, 0, m, LOTUS)); g.put(k, T(0, z + .0015, 0) @ R('x', -pi / 2)); pr = Prof(0, 0, m).to(-.0, .006).to(-.05, .006).to(-.055, 0); g.put(sweep(pr, rect(.86, .86), closed=True, bev=.002, cc=0), T(0, .2985, 0)) if fine(0) else None
    return g
def floor_3a(): return _floor(0)
def floor_3b(): return _floor(1)
def floor_3c(): return _floor(2)
