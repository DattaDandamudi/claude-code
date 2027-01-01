"""Forge, metalwork, lamps, bells and ruins."""
from tk import *
from parts import *
from pieces_a import spl, tk_rot, pillar_square
import sdf
rs = np.random.default_rng
SLAG = 'M_slag_molten'; mid(SLAG)

# ---- beasts
def clay_kirti():
    """Kirtimukha: the glory-face. One metre wide, facing +Z, no lower jaw, pearl ropes from the lip."""
    c = sdf.Clay((-.60, -.62, -.06), (.60, .72, .46), .0075); E, K, U = c.ell, c.cap, c.tube
    E((0, .10, .02), (.40, .38, .16), .05); E((0, .20, .10), (.26, .22, .16), .06); E((.25, -.04, .10), (.15, .13, .13), .05); K((0, .17, .20), (0, .00, .275), .050, .066, .045, mirror=False); E((0, -.035, .285), (.075, .050, .062), .025); E((.075, -.035, .265), (.052, .044, .055), .016); E((.052, -.058, .315), (.021, .015, .022), .006, op='-'); [U([(0, .06 + .034 * i, .335 - .021 * i), (.05, .072 + .034 * i, .305 - .02 * i), (.078, .092 + .034 * i, .27 - .02 * i)], [.010, .010, .003], .006) for i in range(3)]
    E((0, -.13, .19), (.33, .075, .15), .04); E((0, -.24, .16), (.27, .065, .16), .02, op='-'); E((.175, .125, .19), (.098, .086, .085), .010); E((.165, .115, .262), (.034, .034, .022), .004); E((.165, .115, .286), (.013, .013, .014), .005, op='-'); U([(.175 + .100 * cos(a), .125 + .088 * sin(a) - .012 * cos(a), .218) for a in np.linspace(pi, 2 * pi, 12)], .013, .008); U([(.068, .115, .235), (.10, .158, .262), (.165, .178, .278), (.235, .185, .245), (.285, .165, .20)], [.018, .027, .030, .027, .014], .010)
    U(spl([(.028, .165, .285), (.075, .215, .292), (.17, .262, .275), (.29, .285, .20), (.39, .36, .13), (.43, .50, .09), (.36, .59, .08), (.32, .52, .08)], 26), np.interp(np.linspace(0, 1, 26), [0, .25, .5, .8, 1], [.024, .045, .046, .030, .009]), .012); U(spl([(.05, .235, .27), (.12, .30, .265), (.22, .335, .22), (.31, .37, .15)], 12), np.interp(np.linspace(0, 1, 12), [0, .5, 1], [.012, .022, .006]), .008)
    U(spl([(.0, -.105, .325), (.07, -.10, .325), (.16, -.125, .30), (.29, -.10, .24), (.38, -.02, .16), (.40, .07, .12), (.34, .09, .12), (.33, .04, .13)], 22), np.interp(np.linspace(0, 1, 22), [0, .6, 1], [.026, .032, .012]), .01)
    for i in range(7): x = .025 + i * .036; K((x, -.165, .30 - 1.5 * x * x), (x, -.205 - (.0 if i != 4 else .13), .305 - 1.5 * x * x + (.02 if i == 4 else 0)), .017 if i != 4 else .030, .013 if i != 4 else .005, .003)
    for i in range(4): U([(0, .235 + .05 * i, .262 - .035 * i), (.045, .25 + .05 * i, .25 - .035 * i), (.075, .27 + .05 * i, .225 - .035 * i)], [.014, .013, .005], .008)
    for ring, (r0, r1, n, w) in enumerate(((.36, .56, 9, .05), (.30, .44, 8, .045))): # flame mane
        for i in range(n):
            a = pi / 2 - (i + .5 * ring) * (pi * .74) / (n - 1); a2 = a + .16; k = 1 - .10 * abs(cos(a)); U([(r0 * cos(a), .10 + r0 * sin(a), .06 + .05 * ring), ((r0 + r1) / 2 * cos(a - .05) * k, .10 + (r0 + r1) / 2 * sin(a - .05), .085 + .05 * ring), (r1 * cos(a2) * k, .10 + r1 * sin(a2), .05 + .05 * ring)], [w, w * .8, .006], .010, mirror=None if cos(a) > .04 else False)
    c.curl((.45, .10, .09), .085, (0, 0, 1), (0, 1, 0), 1.5, .26, .01); c.curl((.43, -.10, .09), .07, (0, 0, 1), (0, -1, 0), 1.5, .26, .01, flip=-1)
    for x0, x1, d in ((-.27, -.09, .20), (-.09, .09, .26), (.09, .27, .20)): U([(x0, -.17, .20)] + [(x0 + (x1 - x0) * t, -.24 - d * (1 - (2 * t - 1) ** 2), .14 - .05 * (1 - (2 * t - 1) ** 2)) for t in np.linspace(0, 1, 15)] + [(x1, -.17, .20)], .0165, .01, mirror=False); c.beads([(x0 + (x1 - x0) * t, -.24 - d * (1 - (2 * t - 1) ** 2), .14 - .05 * (1 - (2 * t - 1) ** 2)) for t in np.linspace(0, 1, 11)], .025, .008, mirror=False)
    for x, y in ((0, -.54), (.18, -.48)): U([(x, y + .05, .09), (x, y - .02, .09), (x, y - .06, .085)], [.02, .034, .006], .008)
    return c
def clay_makara():
    """Makara head facing +Z: elephant trunk rolled up, crocodile jaws agape, leaf mane trailing back."""
    c = sdf.Clay((-.42, -.52, -.80), (.42, .78, .82), .0085); E, K, U = c.ell, c.cap, c.tube
    E((0, .04, -.05), (.24, .27, .32), .07); K((0, -.02, -.30), (0, .0, -.70), .22, .15, .08, mirror=False); K((0, .10, .12), (0, .12, .42), .175, .125, .06, mirror=False); U(spl([(0, .13, .38), (0, .20, .56), (0, .36, .66), (0, .54, .62), (0, .62, .48), (0, .54, .38), (0, .46, .44)], 26), np.interp(np.linspace(0, 1, 26), [0, .5, 1], [.115, .075, .035]), .04, mirror=False)
    for q in range(7): t = .14 + q * .10; p = spl([(0, .13, .38), (0, .20, .56), (0, .36, .66), (0, .54, .62), (0, .62, .48), (0, .54, .38), (0, .46, .44)], 60); i = int(t * 59); r = np.interp(t, [0, .5, 1], [.115, .075, .035]) * 1.03; d = unit(p[i + 1] - p[i - 1]); u = np.array([1, 0, 0]); v = np.cross(d, u); U([p[i] + r * (cos(a) * u + sin(a) * v) for a in np.linspace(0, 2 * pi, 18)], .010, .006, mirror=False)
    K((0, -.13, .02), (0, -.30, .40), .14, .07, .05, mirror=False); U([(0, -.28, .38), (0, -.31, .47), (0, -.26, .53)], [.07, .05, .02], .02, mirror=False); E((0, -.08, .34), (.14, .10, .30), .03, op='-', mirror=False, rot=tk_rot(.28, 0, 0)); U(spl([(0, -.12, .10), (0, -.16, .28), (0, -.13, .44), (0, -.06, .50)], 10), [.06] * 7 + [.05, .035, .015], .015, mirror=False)
    for i in range(7): z = .14 + i * .048; K((.105 - .004 * i, .02, z), (.108 - .004 * i, -.035 - (.05 if i == 5 else 0), z + .008), .019, .006, .003); K((.10 - .006 * i, -.165 - .018 * i, z - .02), (.102 - .006 * i, -.115 - .018 * i, z), .017, .005, .003)
    U([(.14, .06, .22), (.21, .0, .36), (.22, .04, .48)], [.045, .032, .006], .012); E((.185, .175, .13), (.075, .072, .078), .01); E((.215, .18, .165), (.034, .034, .034), .005); U([(.19 + .02 * cos(a), .175 + .082 * sin(a), .13 + .085 * cos(a)) for a in np.linspace(0, 2 * pi, 18)], .014, .006)
    U(spl([(.10, .23, .24), (.17, .30, .16), (.23, .33, .02), (.27, .45, -.08), (.23, .52, -.10)], 14), np.interp(np.linspace(0, 1, 14), [0, .5, 1], [.03, .042, .01]), .012); E((.27, .12, -.12), (.04, .15, .10), .015, rot=tk_rot(-.5, .2, 0))
    for i, (y, z, s) in enumerate(((.30, -.20, .13), (.10, -.36, .14), (-.12, -.30, .12), (.24, -.50, .115), (.0, -.58, .12), (-.17, -.52, .10))): c.curl((.22 - .02 * (i // 3), y * .9, z), s, (1, .0, .15), (0, 1, .4), 1.55, .27, .012, flip=-1)
    for i in range(5): a = .35 + i * .42; U([(.10, .02 + .22 * sin(a), -.45 - .22 * cos(a) * .6), (.12, .02 + .36 * sin(a), -.52 - .30 * cos(a) * .7), (.10, .06 + .47 * sin(a), -.60 - .30 * cos(a) * .6)], [.055, .045, .006], .015)
    for i in range(6): E((0, .30 - .012 * i * i * .4, .10 - .10 * i), (.022, .05, .055), .012, mirror=False)
    return c
def kirti(w, n=(3600, 900, 160), mat=SCH): g = Geo(); return g.put(sdf.sculpt(clay_kirti, n[Q.lod], mat), S(w))
def makara(w, n=(3200, 800, 150), mat=BUFF): g = Geo(); return g.put(sdf.sculpt(clay_makara, n[Q.lod], mat), S(w))

def torana():
    """Kirti-torana, 6 x 7 x 1.2: coupled columns on moulded pedestals, brackets, foliate arch from makara mouths, kapota eave and glory-face pediment."""
    g = Geo(); m = BUFF; rng = rs(41)
    ped = Prof(-.3, 0, m).to(0, 0).to(0, .16).to(-.04, .18).ogee(-.11, .34, 6, trim=PETAL).to(-.11, .38).to(-.08, .39).arc(-.08, .52, .8, 6).to(-.12, .53).to(-.16, .54).to(-.16, .915, trim=ELEPH).to(-.11, .94).to(-.06, .97).to(-.06, 1.03).to(-.10, 1.05).to(-.10, 1.10).to(-1.2, 1.10)
    for s in (-1, 1): g.put(sweep(ped, rect(.80, .60, s * 2.20), closed=True, uq=.25, maxlen=1.2, cc=.016))
    p = Prof(.25, 1.10, m).to(.25, 1.20).to(.23, 1.22).ogee(.20, 1.34, 4, trim=SPETAL).to(.20, 1.36); p.to(.20, 2.0); p = rings(p, .10, 2).to(.19, 2.12).to(.19, 2.50, trim=CREEP).to(.205, 2.52).to(.205, 2.59, trim=BEADS).to(.185, 2.60).to(.18, 3.12); p = rings(p, .12, 3).to(.18, 3.26).to(.24, 3.29).to(.25, 3.305).to(.24, 3.32).to(.17, 3.34).arc(.17, 3.62, .62, 8).to(.155, 3.64).to(.155, 3.70, trim=ROPE).arc(.26, 3.84, -.3, 5, trim=SPETAL).to(.26, 3.87).to(.1, 3.87)
    col = lathe(p, 24, sm=38, bev=.005, uq=.5); cap = square(Prof(.15, 3.87, m).to(.26, 3.87).to(.29, 3.91).to(.29, 4.02, trim=SPETAL).to(.26, 4.04).to(.26, 4.08).to(.1, 4.08), .27)
    for s in (-1, 1):
        for x in (1.82, 2.58): g.put(col, T(s * x, 0, 0)); g.put(cap, T(s * x, 0, 0))
        if fine(1): g.put(box(s * 2.2 - .42, s * 2.2 + .42, 1.10, 3.6, -.05, .05, m, .01, trim={'+z': JALI, '-z': JALI}) if False else jali_screen(m), T(s * 2.2, 1.10, 0))
        # doubled bracket under the architrave
        br = [(-.80, .34), (-.78, .22), (-.72, .20), (-.64, .12), (-.56, 0), (.56, 0), (.64, .12), (.72, .20), (.78, .22), (.80, .34), (.80, .46), (-.80, .46)]; g.put(extrude(br, -.24, .24, m, .012), T(s * 2.2, 4.06, 0)); [g.put(lo(lambda: bud(.085, .26, m)), T(s * 2.2 + q * .70, 4.04, 0)) for q in (-1, 1)] if fine(1) else None
    pr = Prof(-.30, 4.52, m).to(.30, 4.52).to(.30, 4.60).to(.33, 4.62).to(.33, 4.995, trim=CREEP).to(.38, 5.02).to(.38, 5.10).to(-.38, 5.10).to(-.38, 5.02).to(-.33, 4.995).to(-.33, 4.62, trim=CREEP, flip=True).to(-.30, 4.60).to(-.30, 4.52); pr.closed = True; g.put(sweep(pr, [(-2.95, 0, 0), (2.95, 0, 0)], caps=(True, True), ec=.012, uq=.5, maxlen=1.0))
    g.put(sweep(eave_prof(m, -.24, 5.10, .24, .34, .05).to(-.45, 5.44), rect(3.0, .60), closed=True, maxlen=1.5, bev=.008)); [g.put(kudu(.26, m, d=.08, segs=1), R('y', a) @ T(x, 5.27, .485) @ R('x', -.55)) for a in (0, pi) for x in np.linspace(-2.4, 2.4, 7)] if fine(1) else None
    g.put(sweep(Prof(0, 5.42, m).to(0, 5.52, trim=BEADS).to(.03, 5.54).to(.03, 5.62).to(-.33, 5.62), rect(2.6, .32), closed=True, maxlen=1.5))
    # foliate arch slung between the inner columns
    n = sg(56, 18); th = np.linspace(0, pi, n + 1); X0, Y0, A, B = 0, 3.62, 1.56, .90; f = np.abs(np.sin(th * 5.5)) ** .7; inn = np.stack([(A - .30 + .12 * f) * np.cos(th), Y0 + (B - .30 + .11 * f) * np.sin(th)], 1); out = np.stack([A * np.cos(th), Y0 + B * np.sin(th)], 1); g.put(extrude(np.concatenate([out, inn[::-1]]), -.11, .11, m, .012, sm=40))
    if fine(0): [g.put(tube([(x * .965, Y0 + (y - Y0) * .955, z) for x, y in out[::2]], .028, m, 5)) for z in (.11, -.11)]
    if fine(1): [g.put(petals([(.0, 0), (.05, .07), (.06, .16)], [0.], line_place(.0), .13, m, nv=3), T(X0 + (A - .06) * cos(a), Y0 + (B - .06) * sin(a), 0) @ R('z', a - pi / 2) @ T(0, -.05, .10)) for a in np.linspace(.35, pi - .35, 11)] if fine(0) else None
    for s in (-1, 1): g.put(makara(.55, (2400, 600, 110), m), T(s * 1.56, 3.52, 0) @ R('y', -s * pi / 2))
    # pediment: udgama arch over the eave, makara on the shoulders, glory-face crest
    n = sg(36, 12); th = np.linspace(-.12, pi + .12, n + 1); r = np.stack([1.05 * np.cos(th), 5.72 + .92 * np.sin(th)], 1); g.put(extrude(r, -.20, .20, m, .014, sm=40)); [g.put(rosette(.50, .12, m, 16), R('y', a) @ T(0, 6.02, .197)) for a in (0, pi)]
    if fine(1): [g.put(tube([(x * k, 5.72 + (y - 5.72) * k, z) for x, y in r], rr, m, 6)) for z in (.2, -.2) for k, rr in ((.97, .045), (.86, .022))]; [g.put(petals([(0, 0), (.04, .10), (.02, .22)], [0.], line_place(0.), .17, m, nv=3, bulge=.3), T(1.03 * cos(a), 5.72 + .90 * sin(a), q * -.022) @ R('y', 0 if q > 0 else pi) @ R('z', (a - pi / 2) * q)) for a in np.linspace(.25, pi - .25, 11) for q in (1, -1)] if fine(0) else None
    for s in (-1, 1): g.put(makara(.62, (2400, 600, 110), m), T(s * 1.42, 5.92, 0) @ R('y', s * pi / 2)); g.put(lo(lambda: kalasha(.62, m, segs=20)), T(s * 2.45, 5.60, 0))
    for a in (0, pi): g.put(kirti(.62, (2600, 650, 120), m), R('y', a) @ T(0, 6.62, .14))
    return g
def jali_screen(m): from pieces_b import jali; g = Geo(); return g.put(jali(.62, 2.3, 3, 11, .07, m)) if Q.lod == 0 else g.put(tilepatch(-.31, .31, 0, 2.3, .03, m, JALI)).put(tilepatch(-.31, .31, 0, 2.3, .03, m, JALI), R('y', pi))

def panel_hole(w0, w1, h, nw, y0, nh, dep, mat, arch=True):
    """Trapezoid face (w0 below, w1 above) in the XY plane with an arched niche nw x nh, dep deep, standing at y0. Returns the niche too."""
    g = Geo(); a = nw / 2; ns = nh - a * .9 if arch else nh; k = (6, 4, 0)[Q.lod]
    if k == 0 or not arch: top = [(a, y0 + nh), (-a, y0 + nh)] if not arch else [(a, y0 + ns), (0, y0 + nh), (-a, y0 + ns)]
    else: top = [(a * cos(t), y0 + ns + (nh - ns) * (sin(t) + .12 * (abs(cos(t)) < .2))) for t in np.linspace(0, pi, k + 1)]
    hole = [(-a, y0), (a, y0)] + top; W = lambda y: (w0 + (w1 - w0) * y / h) / 2; H = np.array(hole); n = len(H); out = []
    for x, y in H: # push each hole vertex to the border
        if y <= y0 + 1e-6: out.append((np.sign(x) * W(0), 0))
        else: q = (y - y0) / nh; out.append((np.sign(x) * W(h) if abs(x) > a * .99 and False else x / a * W(h), h) if q > .55 or abs(x) < a * .99 else (np.sign(x) * W(y), y))
    O = np.array(out); V = np.concatenate([np.c_[H, np.zeros(n)], np.c_[O, np.zeros(n)], np.c_[H, np.full(n, -dep)]]); t = []
    for i in range(n): j = (i + 1) % n; t += [(i, n + i, n + j), (i, n + j, j), (i, j, 2 * n + j), (i, 2 * n + j, 2 * n + i)]
    t = np.array(t); bt = earclip(H) + 2 * n; t = np.concatenate([t, bt]); g.add(V, t, boxuv(V, t), mat, 0., 40.); return g

def deepa_stambha():
    """Lamp tower, 2.4 x 9 x 2.4: twelve octagonal drums of eight arched niches with cup shelves (96), an open lantern bowl on top."""
    g = Geo(); m = GRAN
    p = Prof(-1.2, 0, m).to(0, 0).to(0, .16).to(-.05, .18).to(-.05, .24).ogee(-.18, .42, 7, trim=PETAL).to(-.18, .46).to(-.13, .47).arc(-.13, .66, .8, 7).to(-.18, .67).to(-.18, .71).to(-.24, .72).to(-.24, 1.0, trim=GEESE).to(-.18, 1.02).to(-.10, 1.06).to(-.10, 1.14).to(-.20, 1.18).to(-1.2, 1.18); g.put(sweep(p, rect(1.2, 1.2), closed=True, maxlen=1.2, cc=.018, uq=.5))
    N = 12; y = 1.18; H = 7.05; hs = np.linspace(1.18, .82, N); hs = hs / hs.sum() * H; r = lambda yy: .74 - .30 * ((yy - 1.18) / H) ** .9; t8 = tan(pi / 8)
    for i in range(N):
        h = hs[i]; ra, rb = r(y), r(y + h); ring = h * .22; q = Prof(ra * .6, y, m).to(ra + .075, y).to(ra + .10, y + ring * .25).to(ra + .10, y + ring * .6, trim=BEADS if fine(0) and i % 2 == 0 else None).to(ra + .03, y + ring).to(ra * .6, y + ring); g.put(lathe(q, 8, phase=pi / 8, inr=True, keepn=True, sm=25, bev=.008, uq=.5, tol=.01))
        a0, a1 = r(y + ring), r(y + h); hh = h - ring; w0, w1 = 2 * a0 * t8, 2 * a1 * t8; nw = w0 * .50; nh = hh * .74; pn = panel_hole(w0, w1, hh, nw, .03, nh, min(.16, a1 * .4), m); tilt = atan2(a0 - a1, hh); sh = Geo()
        if fine(0):
            fr = [(nw * .5 * k_ * cos(t), .03 + nh - nw * .45 + nw * .48 * k_ * sin(t) * 1.05) for k_ in (1,) for t in np.linspace(-.25, pi + .25, 9)]; sh.put(rafter([(x * 1.14, y_ + .012) for x, y_ in fr], .035, .022, m, True), T(0, 0, .012)); sh.put(sweep(Prof(-.02, -.03, m).to(.045, -.02).to(.06, .0).to(.06, .022).to(-.03, .022), [(-nw * .60, 0, 0), (nw * .60, 0, 0)], caps=(True, True), maxlen=3, bev=.004), T(0, .012, 0))
        elif Q.lod == 1: sh.put(box(-nw * .6, nw * .6, -.02, .034, -.01, .055, m, 0, skip='-z'))
        for k in range(8): M = R('y', k * pi / 4) @ T(0, y + ring, a0) @ R('x', -tilt); g.put(pn, M); g.put(sh, M)
        y += h
    # crown
    q = Prof(.2, y, m).to(.50, y).to(.56, y + .06).to(.56, y + .12, trim=SPETAL).to(.40, y + .18).to(.30, y + .20).to(.26, y + .30).arc(.52, y + .62, -.35, 6, trim=PETAL).to(.52, y + .68).to(.46, y + .68).arc(0, y + .52, -.2, 4); g.put(lathe(q, 24, sm=42)); return g
def deepa_stambha_empties():
    N = 12; H = 7.05; hs = np.linspace(1.18, .82, N); hs = hs / hs.sum() * H; r = lambda yy: .74 - .30 * ((yy - 1.18) / H) ** .9; y = 1.18; E = {}; c = 1
    for i in range(N):
        h = hs[i]; ring = h * .22; a0 = r(y + ring)
        for k in range(8): a = k * pi / 4; E[f'lamp.{c:02d}'] = (float((a0 + .015) * sin(a)), y + ring + .085, float((a0 + .015) * cos(a))); c += 1
        y += h
    E['lamp.97'] = (0., y + .66, 0.); E['fx.01'] = (0., y + .75, 0.); return E

def dhvaja_stambha():
    """Flag column, 1 x 12 x 1: stone pedestal, bronze-sheathed mast of ringed drums, triple yard with leaf bells, water-pot finial."""
    g = Geo(); m = GRAN; b = BRONZE
    p = Prof(-.5, 0, m).to(0, 0).to(0, .12).to(-.03, .135).ogee(-.10, .27, 6, trim=SPETAL).to(-.10, .30).to(-.075, .31).arc(-.075, .42, .8, 6).to(-.11, .43).to(-.13, .44).to(-.13, .80, trim=NICHE if False else CREEP).to(-.10, .82).to(-.05, .86).to(-.05, .94).to(-.12, .98).to(-.5, .98); g.put(sweep(p, rect(.5, .5), closed=True, cc=.014, uq=.25))
    q = Prof(.1, .98, b).to(.36, .98).to(.37, 1.02).ogee(.24, 1.24, 6, trim=PETAL).to(.24, 1.28).to(.26, 1.30).to(.26, 1.36, trim=BEADS).to(.20, 1.40).to(.185, 1.55)
    for i in range(7): y = 1.55 + i * 1.12; r = .185 - i * .0085; q.to(r - .004, y + .86, trim=DIAPER if False else (CREEP if i % 2 == 0 and False else None)).to(r + .012, y + .88).to(r + .035, y + .93).to(r + .035, y + .97, trim=BEADS).to(r + .012, y + 1.02).to(r - .0085, y + 1.04).to(r - .0085, y + 1.12)
    yt = 1.55 + 7 * 1.12; q.to(.12, yt + .02).to(.17, yt + .06).to(.17, yt + .12).to(.12, yt + .18).to(.10, yt + .5).to(.095, 11.15).to(.13, 11.2).to(.13, 11.27).to(.06, 11.30); g.put(lathe(q, 20, sm=40, bev=.004, uq=.5, tol=.008, lock=.03 if Q.lod == 0 else None))
    for i, (yy, L) in enumerate(((9.55, .50), (9.98, .46), (10.41, .42))): # yards
        pl = [(-L, 0), (L, 0), (L + .0, .05), (L * .86, .085), (L * .60, .075), (L * .3, .11), (0, .085), (-L * .3, .11), (-L * .60, .075), (-L * .86, .085), (-L, .05)] if fine(1) else [(-L, 0), (L, 0), (L, .08), (-L, .08)]; g.put(extrude(pl, -.075, .075, b, .008), T(0, yy, 0))
        if fine(1): [g.put(lo(lambda: leafbell(b)), T(x * L, yy, z)) for x in (-.92, -.62, -.34, .34, .62, .92) for z in (-.05, .05)] if fine(0) else [g.put(box(x * L - .015, x * L + .015, yy - .1, yy, -.015, .015, b)) for x in (-.9, -.5, .5, .9)]
    if fine(0): [g.put(tube([(s * .40, 9.60, 0), (s * .37, 10.02, 0), (s * .33, 10.47, 0), (s * .11, 10.95, 0)], .012, b, 5)) for s in (-1, 1)]
    g.put(kalasha(.76, GOLD, segs=20), T(0, 11.24, 0)); return g
def leafbell(m): p = Prof(.004, 0, m).to(.004, -.0).to(.004, -.02); g = lathe(Prof(0, -.095, m).to(.034, -.10).to(.030, -.085).arc(.010, -.03, .45, 4).to(.004, -.025).to(.004, .005), 10, sm=60); return g

# ---- forge
def forge_hearth():
    """Tvashtr's hearth, 7 x 5 x 5. A horseshoe-arched firebox under a corbelled hood, molten basin, two makara spouts, tuyere collars for the bellows, soot-dark iron dogs and tools."""
    g = Geo(); m = GRAN; k = SCH; rng = rs(51)
    for f, w in ((lambda: Prof(-1., 0, m).to(0, 0).to(0, .17).to(-.05, .19).ogee(-.15, .36, 6, trim=PETAL).to(-.15, .40).to(-1., .40), 1.2), (lambda: Prof(-1., .40, m).to(-.12, .40).arc(-.12, .60, .75, 7).to(-.17, .61).to(-.17, .66).to(-1., .66), 1.0), (lambda: Prof(-.3, .66, m).to(-.10, .66).to(-.04, .70).to(-.04, .82, trim=BEADS if False else None).to(-.09, .86).to(-.09, .90).to(-.18, .90).to(-.18, .80), 1.0)):
        g.put(sweep(f(), rect(3.5, 2.5), closed=True, maxlen=.8, cc=.016, uq=.25, joints=[q * w * 1.03 + .5 for q in range(int(23 / w))], rng=rng))
    g.put(quadpatch([(-3.5, .899, 2.41), (3.5, .899, 2.41), (3.5, .899, -2.5), (-3.5, .899, -2.5)], m, nu=6, nv=4)) if Q.lod else g.put(slabs(-3.33, 3.33, -2.33, 2.33, .90, m, rng))
    # firebox: cheek walls, arch ring, hood
    X, zf, zb = 2.05, 1.05, -2.25; R0 = 1.12; cy = .90 + .78
    def arch(r, n=sg(34, 12)): # horseshoe opening outline from foot to foot
        t = np.linspace(-.45, pi + .45, n + 1); P = [(r * cos(a), cy + r * sin(a) * 1.04) for a in t]; return [(r * cos(.45), .90)] + P + [(-r * cos(.45), .90)]
    ap = np.array(arch(R0)); g.put(front_wall(ap, X, .90, 3.35, zf, m, rng)); 
    # moulded arch rings with voussoir breaks
    V = np.array([(x, y, zf - .02) for x, y in ap]); 
    pr = Prof(.62, 0, k).to(.62, .06).to(.56, .10).to(.50, .10).to(.47, .16).to(.30, .16, trim=None).to(.28, .20).to(.10, .20, trim=None).to(.08, .16).to(0, .15).to(0, -1.9)
    pr = Prof(.60, -.02, k).to(.60, .07).to(.54, .11).to(.36, .11, trim=PETAL).to(.34, .19).to(.10, .19, trim=CREEP).to(.07, .14).to(.0, .13).to(.0, -.9); g.put(sweep(pr, V, up=(0, 0, 1), maxlen=9, cc=0, bev=.008, uq=.25, sm=40, caps=(True, True)))
    lin = Prof(0, 0, m).to(0, 1.6); [g.put(quadpatch([(s * X, .9, zf), (s * X, .9, zb), (s * X, 3.35, zb), (s * X, 3.35, zf)] if s > 0 else [(s * X, .9, zb), (s * X, .9, zf), (s * X, 3.35, zf), (s * X, 3.35, zb)], m, nu=2, nv=2)) if Q.lod else g.put(ashlar(-zf if s > 0 else zb, -zb if s > 0 else zf, .90, 3.35, X + .04, .08, m, rng, .42, .8), R('y', s * pi / 2)) for s in (-1, 1)]; g.put(ashlar(-X, X, .9, 3.35, -zb + .04, .08, m, rng), R('y', pi))
    # interior: vaulted fire chamber
    n = sg(16, 7); t = np.linspace(0, pi, n + 1); In = [(1.45, .9)] + [(1.45 * cos(a), 1.9 + 1.15 * sin(a)) for a in t] + [(-1.45, .9)]; In = np.array(In)
    vv = np.concatenate([np.c_[In, np.full(len(In), z)] for z in (zf - .55, -.4, -1.75)]); q = len(In); tt = [x for j in range(2) for i in range(q - 1) for x in ((j * q + i, j * q + i + 1, (j + 1) * q + i + 1), (j * q + i, (j + 1) * q + i + 1, (j + 1) * q + i))]; tt = np.array(tt); g.add(vv, tt, boxuv(vv, tt), m, 0., 50.); bk = earclip(In) + 2 * q; g.add(vv, bk, boxuv(vv, bk), m)
    fi = np.concatenate([np.c_[In, np.full(q, zf - .55)], np.c_[np.stack([np.interp(np.linspace(0, 1, q), np.linspace(0, 1, len(ap)), ap[:, c]) for c in (0, 1)], 1) * (1.12, 1.05), np.full(q, zf - .55)]]); tt = np.array([x for i in range(q - 1) for x in ((i, q + i + 1, i + 1), (i, q + i, q + i + 1))]); P = fi[tt]; nn = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])[:, 2].sum(); tt = tt if nn < 0 else tt[:, ::-1]; g.add(fi, tt, boxuv(fi, tt), m)
    # hood: corbelled courses to 5 m
    hp = Prof(-.6, 3.35, m).to(.02, 3.35).to(.10, 3.42).to(.10, 3.54, trim=BEADS).to(.02, 3.60).to(-.04, 3.62); e = [(-.04, 3.62), (-.42, 3.98), (-.70, 4.34), (-.92, 4.66)]
    for (o0, y0), (o1, y1) in zip(e, e[1:]): hp.to(o0, y0 + .0).to(o0, y0 + (y1 - y0) * .42).to(o0 + .05, y0 + (y1 - y0) * .5).to(o0 + .05, y0 + (y1 - y0) * .62).to(o1, y1)
    hp.to(-.92, 4.80).to(-.84, 4.86).to(-.84, 5.0).to(-1.12, 5.0).to(-1.12, 4.7); cz = (zf + zb) / 2; g.put(sweep(hp, rect(X, (zf - zb) / 2, 0, cz), closed=True, maxlen=1.2, cc=.016, joints=None)); g.put(quadpatch([(-.95, 4.72, cz + .55), (.95, 4.72, cz + .55), (.95, 4.72, cz - .55), (-.95, 4.72, cz - .55)], IRON))
    g.put(kirti(1.02, (5200, 1300, 220), k), T(0, 3.55, zf + .10)); [g.put(kudu(.42, m, d=.10, segs=1), T(s * 1.45, 3.86, zf + .0) @ R('x', -.6)) for s in (-1, 1)] if fine(1) else None
    # basin with molten metal: rounded lip projecting from the mouth
    n = 28 if Q.lod == 0 else 14 if Q.lod == 1 else 8; a = np.linspace(-pi / 2, pi / 2, n + 1); rim = [(-1.12, .90, -1.7)] + [(1.12 * sin(t), .90, .95 + .95 * cos(t)) for t in a] + [(1.12, .90, -1.7)]; g.put(sweep(Prof(.24, 0, k).to(.24, .10).to(.20, .16).to(.20, .26, trim=SPETAL).to(.16, .32).arc(.0, .30, .5, 4).to(-.04, .12), rim, maxlen=9, cc=0, bev=.01, sm=46)); L_ = np.array([(x * .97, 1.10, z) for x, _, z in rim]); tt = earclip(np.c_[L_[:, 0], -L_[:, 2]]); P = L_[tt[0]]; tt = tt if np.cross(P[1] - P[0], P[2] - P[0])[1] > 0 else tt[:, ::-1]; g.add(L_, tt, L_[tt][:, :, [0, 2]], SLAG)
    # spouts and their channels on the plinth top
    for s in (-1, 1):
        g.put(makara(.62, (2600, 650, 120), k), T(s * 1.62, 1.28, 1.42) @ R('y', s * .62)); ch = [(s * 1.95, .90, 1.80), (s * 2.35, .90, 2.10), (s * 2.55, .90, 2.42)]; g.put(tube_channel(ch, .17, k)); g.put(ribbon(ch, .13, .955, SLAG))
        cy_ = Prof(.30, 0, COPPER).to(.30, .08).to(.24, .12).to(.20, .30).to(.23, .34).to(.23, .42).to(.13, .44).to(.13, .10); g.put(lathe(cy_, 18, sm=40), T(s * (X + .02), 1.35, -.70) @ R('z', -s * pi / 2)); g.put(box(s * 2.75 - .5, s * 2.75 + .5, .9, 1.25, -2.2, -1.2, m, .02, chips=1, rng=rng)); 
    if fine(1): # tongs and hammers on the right cheek, iron dogs in the fire
        for x, z0 in ((2.62, .35), (2.85, .15)): g.put(tube([(x, .91, z0 + .45), (x - .12, 1.7, z0 + .1), (x - .33, 2.35, z0 - .1)], .022, IRON, 6)); g.put(tube([(x + .06, .91, z0 + .42), (x - .10, 1.7, z0 + .12), (x - .40, 2.33, z0 - .1)], .022, IRON, 6))
        g.put(tube([(-2.7, .93, .8), (-2.55, 1.9, .30)], .026, WOOD, 6)); g.put(box(-.17, .17, -.08, .08, -.07, .07, IRON, .012), T(-2.55, 1.92, .29) @ R('x', .47) @ R('y', .3)); [g.put(tube([(x, 1.15, -1.5), (x, 1.30, .6), (x, 1.42, .9)], .035, IRON, 6)) for x in (-.55, 0, .55)]
        g.put(coals(rng, m))
    return g
def slabs(x0, x1, z0, z1, y, m, rng):
    g = Geo(); nx, nz = max(1, round((x1 - x0) / 1.0)), max(1, round((z1 - z0) / .8)); xs, zs = np.linspace(x0, x1, nx + 1), np.linspace(z0, z1, nz + 1)
    for j in range(nz):
        off = (j % 2) * .4
        for a, b in zip(xs, xs[1:]): g.put(box(a + .004 + (off if a > x0 else 0), min(x1, b + off) - .004, y - .08, y - .006 * rng.random(), zs[j] + .004, zs[j + 1] - .004, m, .012, off=rng.random(2) * 4, skip='-y'))
    return g
def front_wall(ap, X, y0, y1, z, m, rng):
    """Wall face with a horseshoe opening `ap`, given from right foot over the crown to left foot."""
    P = np.concatenate([[ap[0], (X, y0), (X, y1), (-X, y1), (-X, y0)], ap[1:][::-1]]); V = np.c_[P, np.full(len(P), z)]; t = earclip(P); return Geo().add(V, t, boxuv(V, t), m)
def tube_channel(P, w, m): p = Prof(w + .05, 0, m).to(w + .05, .06).to(w + .02, .085).to(w - .02, .085).to(w - .05, .02); q = Prof(-w + .05, .02, m).to(-w + .02, .085).to(-w - .02, .085).to(-w - .05, .06).to(-w - .05, 0); g = sweep(p, P, maxlen=2, cc=0, bev=.006, caps=(True, True)); return g.put(sweep(q, P, maxlen=2, cc=0, bev=.006, caps=(True, True)))
def ribbon(P, w, y, m): P = np.array(P, float); d = np.gradient(P, axis=0); d /= np.linalg.norm(d, axis=1, keepdims=True); n = np.stack([-d[:, 2], 0 * d[:, 0], d[:, 0]], 1); V = np.concatenate([P + n * w, P - n * w]); V[:, 1] = y; k = len(P); t = np.array([q for i in range(k - 1) for q in ((i, k + i, k + i + 1), (i, k + i + 1, i + 1))]); X = V[t[0]]; t = t if np.cross(X[1] - X[0], X[2] - X[0])[1] > 0 else t[:, ::-1]; return Geo().add(V, t, V[t][:, :, [0, 2]], m)
def chunk(rng, s, m, cuts=7):
    """An angular broken stone: a box shorn by random planes."""
    s = np.asarray(s, float) / 2; g = box(-s[0], s[0], -s[1], s[1], -s[2], s[2], m, 0 if Q.lod or s.min() < .06 else .008, off=rng.random(2) * 5, wear=.6); cuts = (cuts, max(2, cuts // 2), 1)[Q.lod]
    for _ in range(cuts): n = unit(rng.normal(size=3)); clip(g, n, float((np.abs(n) * s).sum()) * (.50 + .22 * rng.random()), m, wear=.35, bump=.0)
    return g
def coals(rng, m):
    g = Geo()
    for i in range(34 if fine(0) else 12): a = rng.random() * 2 * pi; r = .9 * rng.random() ** .5; g.put(lo(lambda: chunk(rng, (.16, .12, .15), IRON, 4)), T(r * cos(a), 1.12 + .10 * rng.random(), -.75 + r * .8 * sin(a)) @ R('y', rng.random() * 6) @ R('x', rng.random() * 6))
    return g
forge_hearth_empties = lambda: {'fx.01': (0, 1.25, -.4), 'fx.02': (0, 1.15, 1.2), 'fx.03': (1.89, 1.30, 1.80), 'fx.04': (-1.89, 1.30, 1.80), 'lamp.01': (0, 1.7, .6), 'socket.01': (2.49, 1.35, -.70), 'socket.02': (-2.49, 1.35, -.70), 'fx.05': (0, 5.0, -.6)}

def bellows():
    """Great smith's bellows, 2 x 2.4 x 3: timber cradle, pleated hide bag between boards, copper nozzle to +Z, treadle pole overhead."""
    g = Geo(); w = WOOD; rng = rs(61); bx = lambda *a, c=.014, **k: g.put(box(*a, w, c, off=rng.random(2) * 4, rng=rng, **k))
    for s in (-1, 1): bx(s * .86 - .075, s * .86 + .075, 0, 2.06, -1.02, -.87); bx(s * .86 - .075, s * .86 + .075, 0, 1.30, .72, .87); bx(s * .86 - .06, s * .86 + .06, .10, .25, -1.36, 1.16); bx(s * .86 - .05, s * .86 + .05, 1.12, 1.24, -.9, .75)
    bx(-1.0, 1.0, .13, .24, -.98, -.90); bx(-1.0, 1.0, .13, .24, .76, .84); bx(-1.0, 1.0, 1.94, 2.08, -1.05, -.84)
    def outline(k, n): # pear-shaped board: broad at the back, narrow at the nozzle
        a = np.linspace(0, 2 * pi, n, endpoint=False); x = .70 * np.sin(a); z = -.18 + .92 * np.cos(a); f = np.interp(z, [-1.1, -.2, .74], [1.0, 1.0, .42]); return np.stack([x * f * k, z * (1 if k == 1 else 1) + (k - 1) * z * .0], 1)
    N = 40 if Q.lod == 0 else 20 if Q.lod == 1 else 10; O = outline(1., N); yb, yt = .30, 1.42
    folds = 6; rows = []; ys = np.linspace(yb + .06, yt - .04, folds * 2 * (3 if Q.lod == 0 else 1) + 1); tl = lambda y: (y - yb) / (yt - yb)
    for j, y in enumerate(ys): ph = (j / (len(ys) - 1)) * folds; k = 1 + .10 * (abs((ph % 1) - .5) * 2) ** (.8) * -1 + .045; tilt = (y - yb) * .16; P = O * k; rows.append(np.c_[P[:, 0], y + (-P[:, 1] - .18) * tl(y) * .30 + (.006 * np.sin(np.arange(N) * 1.7 + j) if Q.lod == 0 else 0), P[:, 1]])
    V = np.concatenate(rows); t, uv = [], []; C = 4.6
    for j in range(len(rows) - 1):
        for i in range(N): a, b = j * N + i, j * N + (i + 1) % N; t += [(a, b, b + N), (a, b + N, a + N)]; u0, u1, v0, v1 = i / N * C, (i + 1) / N * C, j * .07, (j + 1) * .07; uv += [[(u0, v0), (u1, v0), (u1, v1)], [(u0, v0), (u1, v1), (u0, v1)]]
    g.add(V, np.array(t), np.array(uv), LEATHER, -1. if Q.lod == 0 else 0., 62.)
    def board(y, tilt, th=.07):
        B = Geo(); P = outline(1.07, N); poly = np.c_[P[:, 0], -P[:, 1]]; B.put(extrude(poly if poly[0][0] * poly[1][1] - poly[1][0] * poly[0][1] > 0 else poly[::-1], 0, th, w, .010)); M = R('x', -pi / 2); K = Geo().put(B, M); K.warp(lambda v: np.c_[v[:, 0], v[:, 1] + y + (-v[:, 2] - .18) * tilt, v[:, 2]]); g.put(K)
        if fine(1): [g.put(box(-.56, .56, 0, .045, z - .05, z + .05, IRON if i == 1 else w, .008), T(0, y + th + (-z - .18) * tilt, 0) @ np.eye(4)) for i, z in enumerate((-.72, -.25, .2))]
        if fine(0): # nail heads round the hide
            for x, z in P[::2]: g.put(lathe(Prof(.017, -.004, IRON).arc(0, .012, .4, 2), 6, keepn=True, sm=70), T(x * 1.004, y + th / 2 + (-z - .18) * tilt, z * 1.004) @ R('y', atan2(x, z + .18)) @ R('x', pi / 2))
    board(.24, 0.); board(1.36, .30); noz = Prof(.0, 0, COPPER).to(.20, 0).to(.20, .06).to(.16, .10).to(.10, .55).to(.075, .72).to(.095, .735).to(.095, .80).to(.055, .80).to(.055, .6); g.put(lathe(noz, 18, sm=40), T(0, .52, .70) @ R('x', pi / 2)); bx(-.26, .26, .24, .80, .60, .74); g.put(lathe(Prof(.215, 0, IRON).to(.215, .05).to(.19, .05), 18, sm=40), T(0, .52, .72) @ R('x', pi / 2))
    # rocker pole and rope
    g.put(tube([(0, 2.24, -1.50), (.01, 2.20, -.94), (0, 2.12, .1), (-.01, 2.06, 1.15)], [.055, .06, .052, .042], w, 9)); [g.put(box(s * .13 - .04, s * .13 + .04, 2.02, 2.40, -1.02, -.87, w, .01)) for s in (-1, 1)]; g.put(tube([(-.20, 2.30, -.945), (.20, 2.30, -.945)], .025, IRON, 7)); g.put(tube([(0, 2.13, .02), (.01, 1.8, .0), (0, 1.42, -.02)], .016, CLOTH, 5)); g.put(tube([(0, 2.24, -1.45), (.02, 1.4, -1.46), (0, .62, -1.44)], .016, CLOTH, 5)); bx(-.16, .16, .55, .62, -1.49, -1.39)
    if fine(1): g.put(chunk(rs(4), (.34, .30, .28), GRAN, 6), T(.0, 1.62, -.62))
    return g
bellows_empties = lambda: {'fx.01': (0, .52, 1.5), 'socket.01': (0, .52, 1.5), 'socket.02': (-.01, 2.06, 1.12)}

def anvil():
    """Smith's anvil, 1.2 x .8 x .8: horned iron block, hammered bright on top, sunk in a banded timber stump on a stone foot."""
    g = Geo(); p = Prof(.1, 0, GRAN).to(.40, 0).to(.40, .07).to(.37, .10).to(.1, .10); g.put(lathe(p, 14, sm=30, keepn=Q.lod < 2)); q = Prof(.35, .08, WOOD).to(.34, .40).to(.30, .43).to(0, .43); g.put(lathe(q, 22, sm=50, mod=lambda th, y, r: r * (1 + .02 * np.sin(5 * th + 1) + .012 * np.sin(11 * th)))); [g.put(lathe(Prof(.352, y, IRON).to(.364, y).to(.362, y + .05).to(.345, y + .05), 22, sm=40, mod=lambda th, yy, r: r * (1 + .02 * np.sin(5 * th + 1) + .012 * np.sin(11 * th)))) for y in (.14, .33)]
    sec = [(-.30, .43, .20, .17), (-.30, .48, .20, .17), (-.24, .53, .13, .115), (-.24, .60, .13, .115)] # y sections: half length, y, half depth...
    b = Prof(0, .42, IRON).to(0, .47).to(-.02, .49).arc(-.09, .585, -.35, 5).arc(-.02, .665, -.35, 4).to(0, .68).to(0, .785).to(-.006, .80).to(-.155, .80); g.put(quadpatch([(-.21, .80, .016), (.09, .80, .016), (.09, .80, -.016), (-.21, .80, -.016)], IRON)); g.put(sweep(b, rect(.30, .17, -.06), closed=True, cc=.012, maxlen=2))
    n = sg(14, 6); K = sg(9, 4); V, t = [], [] # horn along +X, heel along -X
    for j in range(K + 1): u = j / K; r = .115 * (1 - u) ** .62 + .010; a = np.arange(n) / n * 2 * pi; cy = .69 + .045 * u ** 1.6; V += [(.12 + .48 * u, min(.799, cy + r * sin(x) * .95) if u < 1 else cy, r * 1.25 * cos(x)) for x in a]
    for j in range(K): t += [q for i in range(n) for q in ((j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n), (j * n + i, (j + 1) * n + (i + 1) % n, (j + 1) * n + i))]
    V = np.array(V); t = np.array(t); P = V[t[0]]; nn = np.cross(P[1] - P[0], P[2] - P[0]); t = t if nn @ (P.mean(0) - np.array([.3, .7, 0])) > 0 else t[:, ::-1]; t = np.concatenate([t, [(K * n, K * n + i, K * n + i + 1) for i in range(1, n - 1)]]); g.add(V, t, boxuv(V, t), IRON, .2, 60.)
    g.put(box(-.60, -.30, .70, .795, -.13, .13, IRON, .012)); g.put(box(-.35, .20, .795, .80, -.165, .165, IRON, .002)) if False else None
    if fine(1): g.put(box(-.09, .09, 0, .075, -.045, .045, IRON, .010), T(-.02, .80, .06) @ R('y', .5)) if False else None
    if fine(1): [g.put(tube([(sx * .28, .43, sz * .14), (sx * .33, .47, sz * .19), (sx * .33, .36, sz * .24)], .014, IRON, 5)) for sx in (-1, 1) for sz in (-1, 1)]
    return g

# ---- bells and lamps
def bellbody(D, H, m, segs):
    """Temple bell: thick lip, banded waist, domed crown, three-loop hanger. Mouth at y=0, H to the crown top."""
    r = D / 2; p = Prof(r * .86, H * .02, m).to(r * .98, 0).to(r, H * .02).to(r * .98, H * .055).arc(r * .80, H * .24, -.18, 5).to(r * .815, H * .25).to(r * .815, H * .275).to(r * .79, H * .28).to(r * .735, H * .52, trim=CREEP).to(r * .75, H * .53).to(r * .75, H * .555).to(r * .725, H * .56).to(r * .72, H * .60).to(r * .735, H * .605).to(r * .735, H * .63, trim=BEADS if D > .5 else None).to(r * .71, H * .635).arc(r * .30, H * .86, .42, 7).to(r * .30, H * .89).to(r * .36, H * .90).to(r * .36, H * .93).to(r * .2, H * .94).to(0, H * .94)
    g = Geo(); g.put(lathe(p, segs, sm=42, bev=.002 if D < .5 else .005, uq=.25)); q = Prof(0, H * .80, m); q.arc(r * .62, H * .60, .35, 5).to(r * .70, H * .25).to(r * .86, H * .02); g.put(lathe(q, segs, sm=50)); return g
def loop(r, t, m, n=16): return tube([(r * cos(a), r * sin(a), 0) for a in np.arange(sg(n, 6)) / sg(n, 6) * 2 * pi], t, m, 7, closed=True, up0=(0, 0, 1))
def bell_large(): g = Geo(); g.put(bellbody(.9, 1.06, BRONZE, 44)); [g.put(loop(.085, .022, BRONZE), T(0, 1.05, 0) @ R('y', a)) for a in (0, pi / 2)]; g.put(loop(.07, .020, IRON), T(0, 1.13, 0) @ R('y', pi / 4)); return g
def bell_small(): g = Geo(); g.put(bellbody(.26, .30, BRASS, 28)); g.put(loop(.030, .008, BRASS, 12), T(0, .305, 0)); return g
def bell_large_clapper(): # pivot at the hinge; hangs down -Y
    g = Geo(); g.put(loop(.035, .012, IRON, 10)); g.put(tube([(0, -.03, 0), (0, -.60, 0)], .017, IRON, 7)); p = Prof(0, -.82, IRON).arc(.075, -.70, .4, 5).arc(.02, -.58, .5, 4); g.put(lathe(p, 14, sm=60)); return g
def bell_small_clapper(): g = Geo(); g.put(loop(.010, .004, IRON, 8)); g.put(tube([(0, -.01, 0), (0, -.18, 0)], .005, IRON, 5)); g.put(lathe(Prof(0, -.235, IRON).arc(.022, -.20, .4, 4).arc(.005, -.17, .5, 3), 10, sm=60)); return g
bell_large_empties = lambda: {'socket.01': (0, 1.20, 0), 'socket.02': (0, .80, 0)}
bell_small_empties = lambda: {'socket.01': (0, .33, 0), 'socket.02': (0, .235, 0)}

def lamp_hanging():
    """Five-wick hanging lamp in brass, 1.6 m from drip finial to ceiling hook, on a linked chain."""
    g = Geo(); m = BRASS; p = Prof(0, 0, m).arc(.028, .04, .5, 4).to(.012, .06).to(.03, .075).to(.03, .085).to(.014, .10).to(.014, .13).arc(.13, .165, -.3, 5).to(.135, .18).to(.125, .186).to(.10, .176).to(.03, .172).to(.022, .20).to(.035, .215).to(.035, .23).to(.02, .245).to(.02, .27); g.put(lathe(p, 24, sm=45, bev=.002))
    # five-spouted bowl
    def mod(th, y, r): k = np.maximum(0, np.cos(((th + pi / 5) % (2 * pi / 5)) - pi / 5)) ** 26; f = np.clip((y - .28) / .06, 0, 1); return r * (1 + .50 * k * f * (r > .10))
    q = Prof(.02, .27, m); q.arc(.145, .345, .35, 6).to(.150, .355).to(.140, .356).arc(.03, .30, -.35, 5).to(.02, .30); g.put(lathe(q, 60 if Q.lod == 0 else 30 if Q.lod == 1 else 15, keepn=True, sm=50, bev=.0, mod=mod)); oil = Geo(); n = 40 if Q.lod == 0 else 15; th = np.arange(n) / n * 2 * pi; r = mod(th, .34, np.full(n, .128)) * .97; V = np.concatenate([np.stack([r * np.sin(th), np.full(n, .344), r * np.cos(th)], 1), [[0, .344, 0]]]); t = np.array([(i, (i + 1) % n, n) for i in range(n)]); g.add(V, t, V[t][:, :, [0, 2]], 'M_ghee_oil')
    if fine(1): [g.put(tube([(.10 * sin(a), .345, .10 * cos(a)), (.19 * sin(a), .352, .19 * cos(a)), (.222 * sin(a), .372, .222 * cos(a))], .005, 'M_soot_wick', 5)) for a in np.arange(5) * 2 * pi / 5]
    s = Prof(.016, .30, m).to(.016, .42).to(.03, .43).to(.03, .445).to(.016, .455); s.arc(.016, .53, .7, 5).to(.012, .54).to(.012, .60).arc(.06, .63, -.3, 3).to(.06, .638).to(.02, .655).arc(.02, .70, .8, 4).to(.008, .72).to(.0, .73); g.put(lathe(s, 14, sm=48, bev=.0015)); g.put(loop(.024, .006, m, 10), T(0, .745, 0)); g.put(chain((0, .765, 0), (0, 1.545, 0), .055, .0055, m)); g.put(loop(.030, .008, IRON, 10), T(0, 1.565, 0)); return g
lamp_hanging_empties = lambda: {**{f'lamp.{i + 1:02d}': (.222 * sin(a), .385, .222 * cos(a)) for i, a in enumerate(np.arange(5) * 2 * pi / 5)}, 'socket.01': (0, 1.60, 0)}

def diya():
    """Hand-pinched clay lamp, 9 cm, with ghee and a charred cotton wick at the lip (+Z)."""
    g = Geo(); N = (28, 12, 7)[Q.lod]; th = np.arange(N + 1) / N * 2 * pi; m = TERRA
    def shape(th, y, r): k = np.exp(-(((th + pi) % (2 * pi) - pi) / .42) ** 2); f = np.clip(y / .026, 0, 1) ** 1.5; return r * (1 + f * (.20 * k - .035 * np.exp(-((((th + pi) % (2 * pi) - pi) / .9) ** 2)) - .0) + .010 * np.sin(3 * th + 1) * f)
    p = Prof(0, .001, m).to(.018, 0).to(.0215, .0025).arc(.0375, .0245, .28, 5).arc(.0338, .0258, .9, 3).arc(.012, .0075, -.32, 4).to(0, .0070) if Q.lod == 0 else Prof(.017, 0, m).to(.030, .012).to(.0375, .0250).to(.0335, .0250).to(.018, .010).to(0, .008) if Q.lod == 1 else Prof(.017, 0, m).to(.0375, .025).to(.034, .024).to(.022, .012)
    l = Q.lod; Q.lod = 0; q = lathe(p, N, keepn=True, sm=62, bev=0, mod=shape); Q.lod = l; f = q.flat(); lift = lambda v: np.c_[v[:, 0], v[:, 1] + .0055 * np.exp(-((v[:, 0] / .016) ** 2)) * np.clip((v[:, 2] - .022) / .02, 0, 1), v[:, 2]]; q.warp(lift); g.put(q)
    if True:
        n = N; t0 = th[:-1]; r = shape(t0, .0205, np.full(n, .0318)) * .985; V = np.concatenate([np.stack([r * np.sin(t0), np.full(n, .0205), r * np.cos(t0)], 1), [[0, .0203, 0]]]); t = np.array([(i, (i + 1) % n, n) for i in range(n)]); g.add(V, t, V[t][:, :, [0, 2]] * 4, 'M_ghee_oil', 0., 60.)
        if l == 2: return Geo().put(g, S(1.19))
        W = [(-.006, .0215, -.004), (-.002, .0222, .014), (0, .0255, .030), (0, .0315, .0375), (0, .0365, .0385)]; g.put(tube(W[:4], [.0019, .0020, .0019, .0018], CLOTH, 6 if l == 0 else 4)); g.put(tube(W[3:], [.0018, .0011], 'M_soot_wick', 6 if l == 0 else 4))
    return Geo().put(g, S(1.19))
diya_empties = lambda: {'lamp.01': (0, .052, .0455)}

# ---- ruins
def fracture(poly, y, amp, rng, m, n=7):
    """Rough broken face over a convex XZ polygon, rim at height y."""
    P = np.asarray(poly, float); c = P.mean(0); K = len(P); per = (3, 2, 1)[Q.lod]; E = np.concatenate([P[i] + (P[(i + 1) % K] - P[i]) * np.arange(per)[:, None] / per for i in range(K)]); R_ = (4, 2, 1)[Q.lod]; V = [np.c_[E[:, 0], np.full(len(E), y), E[:, 1]]]; k = len(E)
    for j in range(1, R_): f = 1 - j / R_; Q_ = c + (E - c) * (f + (rng.random(k)[:, None] - .5) * .18); V.append(np.c_[Q_[:, 0], y + amp * (rng.random(k) - .35), Q_[:, 1]])
    V.append([[c[0], y + amp * .4, c[1]]]); V = np.concatenate(V); t = [q for j in range(R_ - 1) for i in range(k) for q in ((j * k + i, j * k + (i + 1) % k, (j + 1) * k + (i + 1) % k), (j * k + i, (j + 1) * k + (i + 1) % k, (j + 1) * k + i))] + [((R_ - 1) * k + i, (R_ - 1) * k + (i + 1) % k, R_ * k) for i in range(k)]; t = np.array(t); X = V[t]; nn = np.cross(X[:, 1] - X[:, 0], X[:, 2] - X[:, 0])[:, 1]; t = t if nn.sum() > 0 else t[:, ::-1]; return Geo().add(V, t, boxuv(V, t), m, .3, 28.)
def settle(g, sink=.03): return T(0, -g.bounds()[0][1] - sink, 0)
def _drop(g, q, x, z, rng, h=0., sink=.03, tilt=.5):
    M = R('y', rng.random() * 2 * pi) @ R('x', (rng.random() - .5) * 2 * tilt) @ R('z', (rng.random() - .5) * 2 * tilt); k = Geo().put(q, M); lo_, _ = k.bounds(); g.put(k, T(x, h - lo_[1] - sink, z))
def carved_frag(rng, m, L=.8, kind=0):
    """A length of real moulding snapped at both ends."""
    f = [lambda: Prof(-.35, 0, m).to(0, 0).to(0, .16).to(-.04, .18).ogee(-.12, .34, 5, trim=PETAL).to(-.12, .38).to(-.35, .38).to(-.35, 0), lambda: eave_prof(m, -.30, .06, .30, .34, .05).to(-.42, .40).to(-.42, .0).to(-.30, .0).to(-.30, .06), lambda: Prof(-.30, 0, m).to(0, 0).to(0, .06).to(-.03, .08).to(-.03, .40, trim=CREEP).to(0, .42).to(0, .48).to(-.30, .48).to(-.30, 0)][kind]
    p = f(); p.closed = True; g = sweep(p, [(-L / 2, 0, .2), (L / 2, 0, .2)], caps=(True, True), maxlen=.4, span=(0, 3))
    for s in (-1, 1):
        for _ in range((3, 2, 1)[Q.lod]): n = unit((s, (rng.random() - .5) * 1.3, (rng.random() - .5) * 1.3)); clip(g, n, float(n @ np.array([s * L * .42, .2, 0])) + .02 * rng.random(), m, wear=.35)
    g.warp(lambda v: v - np.array([0, .2, 0])); return g
def rubble_a():
    """A slumped heap of dressed blocks and spalls about 2.6 m across."""
    g = Geo(); m = GRAN; rng = rs(71); big = [(0, 0, .0, .62), (-.62, .22, 0, .5), (.60, -.18, 0, .52), (.18, .66, 0, .45), (-.25, -.60, 0, .48), (.08, .05, .36, .44), (-.38, .02, .30, .38), (.85, .52, 0, .34), (-.95, -.35, 0, .32)]
    for x, z, h, s in big: _drop(g, chunk(rng, (s * 1.35, s * .8, s), m, 4 if s > .4 else 6), x, z, rng, h, .06, .28)
    for i in range(26 if fine(0) else 8 if fine(1) else 0): a = rng.random() * 2 * pi; r = .55 + .75 * rng.random(); s = .07 + .12 * rng.random() ** 2; _drop(g, lo(lambda: chunk(rng, (s * 1.4, s, s * 1.1), m, 6)), r * cos(a) * 1.0, r * sin(a) * .8, rng, 0, .015, 3)
    return g
def rubble_b():
    """Fallen members: a snapped eave stone, a petal course and a frieze block leaning together."""
    g = Geo(); m = GRAN; rng = rs(72)
    for kind, M in ((1, T(-.35, .0, .1) @ R('y', .5) @ R('x', -.55)), (0, T(.62, .0, -.12) @ R('y', -.9) @ R('z', .22)), (2, T(.05, .0, -.62) @ R('y', 2.6) @ R('x', 1.35))): q = Geo().put(carved_frag(rng, m, 1.15 - .15 * kind, kind), M); g.put(q, settle(q, .05))
    for x, z, s in ((-.95, .55, .34), (.55, .70, .30), (-.80, -.55, .30), (1.15, .35, .24), (.0, .55, .2)): _drop(g, chunk(rng, (s * 1.4, s * .8, s), m, 6), x, z, rng, 0, .04, .5)
    for i in range(18 if fine(0) else 5 if fine(1) else 0): a = rng.random() * 2 * pi; r = .7 + .6 * rng.random(); s = .05 + .09 * rng.random(); _drop(g, lo(lambda: chunk(rng, (s * 1.4, s, s * 1.1), m, 6)), r * cos(a), r * sin(a) * .8, rng, 0, .01, 3)
    return g
def rubble_c():
    """Low scatter of chips and gravel-sized spalls, 1.8 m."""
    g = Geo(); m = GRAN; rng = rs(73); n = (46, 18, 6)[Q.lod]
    for i in range(n): a = rng.random() * 2 * pi; r = .88 * rng.random() ** .6; s = (.05 + .20 * rng.random() ** 3) * (1.15 - .5 * r) * (1 if Q.lod == 0 else 1.3); _drop(g, chunk(rng, (s * 1.5, s * .7, s * 1.1), m, 6 if s > .12 else 4), r * cos(a), r * sin(a), rng, 0, .012, .7)
    return g
def rough(g, amp, rng):
    """Turn the flat cut faces (tagged by clip, each one convex region) into a jagged fracture: scatter points over the face, triangulate, lift them off the plane."""
    from scipy.spatial import Delaunay, ConvexHull
    f = g.flat(); V, t = f['v'], f['t']; cut_ = np.abs(f['w'][:, 0] - CUT) < 1e-6; T_ = V[t[cut_]]; out = Geo(); q = {k: (f[k][~cut_] if k != 'v' else V) for k in Geo.F}; out.c = [q]; out.nv, out.np = len(V), g.np
    if not len(T_): return out
    N = np.cross(T_[:, 1] - T_[:, 0], T_[:, 2] - T_[:, 0]); A = np.linalg.norm(N, axis=1); T_, N = T_[A > 1e-9], (N[A > 1e-9].T / A[A > 1e-9]).T; key = np.round(np.c_[N, (N * T_[:, 0]).sum(1)] * 200).astype(int); step = (.085, .20, 9.)[Q.lod]
    while len(T_):
        n = N[0]; d = float(n @ T_[0, 0]); same = (N @ n > .9995) & (np.abs(T_[:, 0] @ n - d) < 2e-3); P = T_[same].reshape(-1, 3); T_, N = T_[~same], N[~same]
        a = unit(np.cross(n, (0., 0., 1.) if abs(n[2]) < .9 else (1., 0., 0.))); b = np.cross(n, a); p = np.c_[P @ a, P @ b]; h = ConvexHull(p); B = p[h.vertices]
        E = np.roll(B, -1, 0) - B; L = np.linalg.norm(E, axis=1); keep = L > .004; B = B[keep]; E = np.roll(B, -1, 0) - B; L = np.linalg.norm(E, axis=1); en = np.c_[E[:, 1], -E[:, 0]] / L[:, None]
        lo_, hi = B.min(0), B.max(0); G = np.stack(np.meshgrid(np.arange(lo_[0], hi[0], step), np.arange(lo_[1], hi[1], step)), -1).reshape(-1, 2) + (rng.random((max(1, int(np.ceil((hi[1] - lo_[1]) / step))) * max(1, int(np.ceil((hi[0] - lo_[0]) / step))), 2)) * .8 + .1) * step
        dist = -((G[:, None] - B[None]) * en[None]).sum(-1).max(1); G, dist = G[dist > step * .35], dist[dist > step * .35]; X = np.concatenate([B, G]); z = np.r_[np.zeros(len(B)), amp * (rng.random(len(G)) * 1.4 - .75) * np.minimum(1, dist / .09)]
        tr = Delaunay(X).simplices; x = X[tr]; ar = (x[:, 1, 0] - x[:, 0, 0]) * (x[:, 2, 1] - x[:, 0, 1]) - (x[:, 1, 1] - x[:, 0, 1]) * (x[:, 2, 0] - x[:, 0, 0]); tr = np.where(ar[:, None] < 0, tr[:, ::-1], tr)[np.abs(ar) > 1e-6]
        W = X[:, :1] * a + X[:, 1:] * b + n * (d + z)[:, None]; out.add(W, tr, boxuv(W, tr), GRAN, .35, 25.)
        if Q.lod < 2: k = len(B); W = np.concatenate([B[:, :1] * a + B[:, 1:] * b + n * d, [B.mean(0)[0] * a + B.mean(0)[1] * b + n * (d - .20)]]); tr = np.array([((i + 1) % k, i, k) for i in range(k)]); out.add(W, tr, boxuv(W, tr), GRAN, 0., KEEP) # underside of the overhang past the recessed panels
    return out
def broken_pillar_a():
    """Standing stump of the square pier, snapped through the middle cube with spalled corners."""
    rng = rs(81); m = GRAN; g = Geo(); s = pillar_square(); clip(s, (.10, 1, -.06), 2.22, m, wear=CUT, hull=True)
    for a, h, k in ((.7, 2.06, .8), (2.5, 2.10, 1.1), (4.0, 1.98, .7)): n = unit((cos(a), k, sin(a))); clip(s, n, float(n @ np.array([cos(a) * .25, h, sin(a) * .25])), m, wear=CUT, hull=True)
    g.put(rough(s, .06, rng))
    for x, z, q in ((.62, .30, .26), (-.50, .52, .20), (.45, -.55, .17), (-.62, -.25, .14)): _drop(g, chunk(rng, (q * 1.4, q, q), m, 6), x, z, rng, 0, .03, .6)
    return g
def broken_pillar_b():
    """The rest of it: shaft and capital lying in two pieces along X, about 3 m."""
    rng = rs(82); m = GRAN; g = Geo()
    for y0, y1 in ((2.12, 3.60), (3.66, 0)):
        s = pillar_square(); clip(s, (.10, -1, .16), -(y0 + .04), m, wear=CUT, hull=True)
        if y1: clip(s, (-.14, 1, .08), y1 - .10, m, wear=CUT, hull=True); n = unit((.6, .7, .4)); clip(s, n, float(n @ np.array([.2, y1 - .16, .14])), m, wear=CUT, hull=True)
        n = unit((-.7, -.6, .3)); clip(s, n, float(n @ np.array([-.22, y0 + .12, .1])), m, wear=CUT, hull=True); s = rough(s, .06, rng)
        q = Geo().put(s, (T(-.72, 0, -.05) @ R('y', .12) if y1 else T(.98, 0, .12) @ R('y', -.35)) @ R('x', .3 if y1 else .78) @ R('z', -pi / 2) @ T(0, -(y0 + (y1 or 4.5)) / 2, 0)); g.put(q, settle(q, .05))
    for x, z, q in ((.12, .35, .26), (.05, -.45, .22), (-1.0, .55, .18), (1.2, -.55, .16), (.35, .62, .12)): _drop(g, chunk(rng, (q * 1.4, q, q), m, 6), x, z, rng, 0, .03, .6)
    return g
