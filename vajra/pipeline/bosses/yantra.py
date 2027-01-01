"""YANTRA-DVARAPALA: five metres of bronze over a furnace. Every function returns one rigid part as digital clay, in the T pose, metres.   python yantra.py <part> out.png [h] [views=az:el,..]"""
from orn import *
from beast import Loc, face as simha, mane
from cfg import *
T = np.linspace; Z = np.zeros; A3 = lambda *p: np.array(p, float)
j = {k: A3(*v) for k, v in J['yantra'].items()}
both = (1, -1)
def circ(c, r, axis, n=64, a0=0., a1=360., ry=None):
    """points of a circle about an axis, starting at the side nearest the viewer"""
    y = unit(axis); z = A3(0, 0, 1) if abs(y[2]) < .9 else A3(0, 1, 0); z = unit(z - y * (z @ y)); x = np.cross(y, z); a = np.radians(T(a0, a1, n)); return np.asarray(c, float) + (np.sin(a) * r)[:, None] * x + (np.cos(a) * (r if ry is None else ry))[:, None] * z
def band(v, c, r, axis, w, t, bead=0., k=.004, n=72, sq=.35, **kw):
    P = circ(c, r, axis, n); N = unit_rows(P - np.asarray(c)); v.stroke(P, w, t, N, k=k, sq=sq, **kw)
    if bead: beads(v, P + N * t * .7, bead, cling=False, k=.002)
def unit_rows(a): return a / np.maximum(1e-9, np.linalg.norm(a, axis=1, keepdims=True))
def rivets(v, c, r, axis, n, s, k=.002, off=0.): P = circ(c, r, axis, n + 1, off, 360 + off)[:-1]; v.balls(P, s, k)
def lotus_cap(v, c, axis, r, h, petals=12, k=.004, up=(0, 1, 0)):
    """The bearing: a lotus seen from above, over an axle."""
    a = unit(axis); v.lathe(c, [(r * 1.06, -h * .5), (r * 1.10, -h * .2), (r * 1.04, .02 * h), (r * .95, h * .10), (0, h * .10)], a, k=k); rosette(v, np.asarray(c) + a * h * .12, a, r * .98, petals=petals, h=h * .75, k=k, layers=2, up=up); v.lathe(np.asarray(c) + a * h * .55, [(r * .24, 0), (r * .24, h * .32), (r * .16, h * .46), (0, h * .46)], a, k=.002); band(v, c, r * 1.07, a, h * .16, h * .14, bead=r * .055)

# ---------------------------------------------------------------------------------------------------------------- head
K_ = 2.85; EYE = A3(0, 4.470, .205)                                       # life size -> metres, where the middle of the eyes goes
def head(h=.004):
    z = np.load(f'{TMP}/head.npz'); e = (z['J_eye.L'][0] + z['J_eye.R'][0]) / 2; g = lambda p: (np.asarray(p, float) - e) * K_ + EYE
    v = Vol((-.42, 4.00, -.44), (.42, 5.40, .46), h); b = Vol.from_mesh(g(z['V']), z['F'], h, lo=v.lo, hi=v.hi, band=.035); v.D = np.minimum(v.D, b.D[:v.n[0], :v.n[1], :v.n[2]]); v.blur(.0045)
    f = A3(0, 0, 1); up = A3(0, 1, 0); nn = lambda q: v.normal(q, 3); ex = (z['J_eye.L'][0] - e) * K_
    sn = lambda P: v.snap(np.asarray(P, float) * [1, 1, 0] + [0, 0, .46], (0, 0, -1), .5)
    L = lambda s, *P: np.array([[s * x, EYE[1] + y, 0] for x, y in P])
    for s in both:
        c = A3(s * ex[0], EYE[1] + ex[1], EYE[2] + ex[2])
        v.ell(c + A3(s * .004, -.004, .040), (.074, .046, .062), .012)                             # the lid: one full, quiet lotus petal
        u = T(-1, 1, 25); x = .0045 + u * .083                                                      # lower edge of the upper lid, drawn out to a fish tail
        lid = lambda y0, d, x_=x: sn(np.stack([s * (ex[0] + x_), EYE[1] + ex[1] + y0 + d * (1 - np.abs(u) ** 2.2) + .007 * u, 0 * u], 1))
        q = lid(-.008, -.0205); v.stroke(q, np.interp(u, [-1, 0, 1], [.0030, .0062, .0026]), .0085, nn(q), k=.003); q = lid(-.0085, -.0330); v.stroke(q, np.interp(u, [-1, 0, 1], [.0025, .0046, .0025]), .0060, nn(q), k=.003)
        q = lid(-.0082, -.0268); v.stroke(q, np.interp(u, [-1, -.7, 0, .7, 1], [.0006, .0022, .0036, .0024, .0006]), .016, nn(q), k=.0015, op=CUT)           # the slit the light looks out of
        q = lid(.002, .0330); v.stroke(q, .0020, .0050, nn(q), k=.004, op=CUT)                       # crease above the lid
        q = sn(spline(L(s, (.022, .060), (.050, .092), (.092, .105), (.140, .092), (.176, .060)), 30)); v.stroke(q, np.interp(T(0, 1, len(q)), [0, .35, 1], [.0060, .0078, .0022]), .0085, nn(q), k=.005)   # the bow of the brow
        q = sn(spline(L(s, (.055, -.118), (.078, -.150), (.090, -.196)), 14)); v.stroke(q, .004, .003, nn(q), k=.016, op=CUT)                                                      # a cheek that is about to smile
        v.ell(A3(s * .112, EYE[1] - .118, .205), (.052, .050, .050), .06)
    # mouth: full lips, corners lifted
    x = T(-1, 1, 31); ym = EYE[1] - .2160; lw = .0820; a = np.abs(x)
    mid = sn(np.stack([x * lw, ym - .0035 * np.cos(x * pi * 1.7) * (a < .6) + .0190 * a ** 2.4, 0 * x], 1)); ul = sn(np.stack([x * lw * .97, ym + .0150 + .0042 * np.cos(x * pi * 2.1) * (a < .5) * -1 + .0055 * a ** 2, 0 * x], 1)); ll = sn(np.stack([x * lw * .86, ym - .0205 + .0230 * a ** 2.1, 0 * x], 1))
    v.stroke(ul, .0122 * np.sqrt(np.clip(1.01 - x * x, .03, 1)), .0115 * np.sqrt(np.clip(1.02 - x * x, .05, 1)), nn(ul), k=.007); v.stroke(ll, .0160 * np.sqrt(np.clip(1.01 - x * x, .03, 1)), .0150 * np.sqrt(np.clip(1.02 - x * x, .05, 1)), nn(ll), k=.007)
    v.stroke(mid, np.interp(a, [0, .8, 1], [.0032, .0030, .0052]), .0125, nn(mid), k=.003, op=CUT)
    for s in both: v.ell(A3(s * (lw + .009), ym + .0185, mid[-1, 2] - .004), (.0095, .0085, .014), .010, op=CUT)
    edge = sn(np.stack([x * lw * .90, ym + .0270 - .0052 * np.cos(x * pi * 2.2) * (a < .5) - .0045 * a ** 2, 0 * x], 1)); v.stroke(edge, .0016, .0040, nn(edge), k=.002)
    v.ell(sn([[0, EYE[1] + .118, 0]])[0], (.0135, .0165, .008), .004); q = sn(L(1, (0, .150), (0, .182))); v.stroke(q, (.004, .0015), .005, nn(q), k=.003)                  # urna
    # seams of the casting: the face is a plate set into the head, held with pins
    for s in both:
        q = np.array([[s * .232 * math.cos(t), EYE[1] - .060 + .255 * math.sin(t), 0] for t in np.radians(T(-78, 40, 34))]); q = v.cling(v.snap(np.column_stack([q[:, :2], np.full(len(q), .46)]), (0, 0, -1), .9)); v.stroke(q, .0026, .008, nn(q), k=.002, op=CUT)
        for p in q[3::6]: n = nn([p])[0]; t = unit(np.cross(n, up)) * s; v.balls([p + t * .016 + n * .001], .0052, .0015)
    # ears drawn long by the weight of the rings
    for s in both:
        C = A3(s * .232, 4.455, .012); v.stroke(spline([C + (0, .085, -.02), C + (s * .030, .100, -.045), C + (s * .040, .040, -.065), C + (s * .026, -.050, -.035), C + (s * .018, -.130, -.005)], 24), np.interp(T(0, 1, 25), [0, .4, 1], [.012, .017, .013]), k=.008); v.stroke(spline([C + (s * .008, .045, -.01), C + (s * .024, .02, -.035), C + (s * .014, -.05, -.02)], 14), .010, k=.006)
        o = C + A3(s * .032, -.205, .012); n = unit(A3(s * .80, 0, .62)); R = frame(n)                # patra-kundala: a wheel with a lotus hub, a pearl drop under it
        v.lathe(o, [(.100, -.022), (.110, -.012), (.110, .012), (.100, .022), (0, .022)], n, k=.003); v.lathe(o + n * .030, [(.073, -.02), (.073, .010), (0, .010)], n, k=.002, op=CUT); rosette(v, o + n * .016, n, .066, petals=10, h=.030); P = circ(o + n * .016, .0915, n, 28)[:-1]; v.balls(P, .0098, .002)
        for a_ in T(0, 2 * pi, 15)[:-1]: d = R[:, 0] * math.sin(a_) + R[:, 1] * math.cos(a_); v.stroke([o + d * .108, o + d * .126], (.012, .003), .010, n, k=.002)
        v.stroke([C + (s * .018, -.110, -.003), o + R[:, 1] * .10], .015, k=.006); tassel(v, o - R[:, 1] * .196, .080, .022, k=.003)
        for i in range(3): a_ = np.radians(T(-46, 46, 15)); r_ = .140 + .020 * i; v.balls(o + (np.sin(a_) * r_)[:, None] * R[:, 0] - (np.cos(a_) * r_)[:, None] * R[:, 1], .0088 - .0008 * i, .002)
    # hair: rows of snail curls below the crown at the back, combed bands at the temples
    for i, (y, r) in enumerate(((4.585, .268), (4.525, .272), (4.465, .266), (4.405, .246), (4.345, .216))):
        n = 13 - i
        for a_ in np.radians(T(104, 256, n) + 5 * (i % 2)): d = A3(math.sin(a_), 0, math.cos(a_)); p = v.snap([[d[0] * .5, y, d[2] * .5]], -d, .5)[0]; snail(v, p, .030, d, up, flip=1 if d[0] > 0 else -1, k=.004, h=.5)
    crown(v, h); v.field(lambda X_, Y, Z_: np.maximum(4.170 - Y, .0 * Y - 1), hi=(.20, 4.24, .16), lo=(-.20, 4.00, -.30), k=.01, op=AND) if False else v.ell((0, 3.99, -.02), (.22, .19, .24), .012, op=CUT); return v
def crown(v, h):
    """Kirita-mukuta: a tower of four tiers, each a smaller shrine of the one below."""
    c = A3(0, 0, -.020); o = lambda y: A3(0, y, -.020)
    v.lathe(c, [(.270, 4.600), (.300, 4.606), (.308, 4.625), (.300, 4.646), (.285, 4.652), (.285, 4.690), (.305, 4.696), (.312, 4.712), (.303, 4.730), (.280, 4.738), (0, 4.738)], k=.006)
    beads(v, ring(o(4.671), .2875), .0125, cling=False); beads(v, ring(o(4.626), .309), .0075, cling=False, gap=2.2)
    body = [(.262, 4.73), (.252, 4.822), (.222, 4.842), (.214, 4.912), (.184, 4.930), (.176, 4.995), (.146, 5.012), (.138, 5.068), (.108, 5.085), (.098, 5.135), (.070, 5.165), (0, 5.17)]; v.lathe(c, body, k=.004)
    prof = lambda y: np.interp(y, [p[1] for p in body], [p[0] for p in body])
    for i, y in enumerate((4.822, 4.912, 4.995, 5.068)): r = prof(y); band(v, o(y), r + .004, (0, 1, 0), .0125 - .0012 * i, .016 - .002 * i, k=.003); beads(v, ring(o(y + .019 - .002 * i), prof(y + .019) + .006), .0065 - .0005 * i, cling=False, gap=2.15); beads(v, ring(o(y - .019 + .002 * i), prof(y - .019) + .006), .0065 - .0005 * i, cling=False, gap=2.15)
    for i, (y0, y1, n, off) in enumerate(((4.740, 4.800, 16, 0), (4.845, 4.892, 14, .5), (4.935, 4.977, 12, 0), (5.015, 5.050, 10, .5))):        # a niche on every face of every tier
        ym, hh = (y0 + y1) / 2, (y1 - y0) / 2
        for q in range(n):
            a_ = (q + off) * 2 * pi / n; d = A3(math.sin(a_), 0, math.cos(a_)); R = frame(d); r = prof(ym); w = r * pi / n * .80; p = o(ym) + d * r; rosette(v, p + d * .004, d, min(hh * .92, w), petals=8, h=.018, layers=1, k=.002)
            for e in both: v.stroke([p + R[:, 0] * e * w * 1.05 - R[:, 1] * hh, p + R[:, 0] * e * w * 1.05 + R[:, 1] * hh], .0045, .008, d, k=.002)
    v.lathe(o(5.165), [(.090, 0), (.105, .012), (.088, .026), (.048, .034), (.040, .048), (.060, .062), (.066, .085), (.050, .115), (.022, .140), (.010, .165), (0, .170)], k=.003); petal_bowl(v, o(5.165), [(.045, .050), (.066, .085), (.050, .116), (.022, .141)], 8, .012); beads(v, ring(o(5.178), .104), .0075, cling=False)
    # the four crests: front with a kirtimukha, sides and back lotus leaves
    for a_, s in ((0, 1.22), (90, .92), (270, .92), (180, 1.0), (45, .72), (315, .72), (135, .72), (225, .72)):
        t = math.radians(a_); d = A3(math.sin(t), 0, math.cos(t)); R = frame(unit(d + A3(0, .16, 0))); p = o(4.690) + d * .300; F2 = [(-.072, -.01), (-.088, .050), (-.070, .105), (-.030, .150), (0, .200), (.030, .150), (.070, .105), (.088, .050), (.072, -.01)]; S2 = spline([(x * s, y * s, 0) for x, y in F2], 40)[:, :2]
        v.extrude(p + R[:, 2] * .008, S2, .012, R, rd=.006, k=.004); P = p + R[:, 2] * .022 + S2[:, :1] * .93 * R[:, 0] + S2[:, 1:] * .95 * R[:, 1]; v.balls(resample(P, .0165), .0068, .002)
        if a_ == 0: simha(Loc(v, p + R[:, 1] * .085 + R[:, 2] * .008, R, .060), jaw=False)
        else: rosette(v, p + R[:, 1] * .062 * s + R[:, 2] * .018, R[:, 2], .046 * s, petals=8, h=.02); v.stroke(spline([p + R[:, 1] * .11 * s + R[:, 2] * .018, p + R[:, 1] * .145 * s + R[:, 2] * .024, p + R[:, 1] * .175 * s + R[:, 2] * .016], 8), (.014 * s, .003), .008, R[:, 2], k=.003)
def halo(h=.005):
    """Siras-chakra, the wheel behind the head. In him it is the governor: a real gear."""
    c = A3(0, 4.545, -.395); v = Vol((-.56, 3.97, -.47), (.56, 5.12, -.31), h); n = A3(0, 0, 1)
    v.lathe(c, [(.415, -.016), (.425, -.008), (.425, .010), (.410, .018), (0, .018)], n, k=.002); v.lathe(c, [(.335, -.1), (.335, .1), (0, .1)], n, op=CUT, k=.002); v.lathe(c, [(.150, -.020), (.160, .0), (.150, .022), (0, .022)], n, k=.003); v.lathe(c, [(.085, -.022), (.092, .020), (.070, .034), (0, .034)], n, k=.003)
    rosette(v, c + A3(0, 0, -.018), (0, 0, -1), .135, petals=12, h=.03)
    for i in range(16):
        a_ = i * 2 * pi / 16; d = A3(math.sin(a_), math.cos(a_), 0); q = A3(d[1], -d[0], 0); v.stroke(spline([c + d * .15, c + d * .21 + q * .014, c + d * .27 - q * .008, c + d * .345], 12), np.interp(T(0, 1, 13), [0, .3, .7, 1], [.017, .010, .016, .020]), .012, n, k=.006); v.balls([c + d * .245 + (0, 0, .004)], .015, .003)
    for i in range(32):
        a_ = (i + .5) * 2 * pi / 32; d = A3(math.sin(a_), math.cos(a_), 0); q = A3(d[1], -d[0], 0)
        if i % 2: v.stroke(spline([c + d * .415, c + d * .470 + q * .010, c + d * .525 - q * .010], 8), (.030, .026, .003), .011, n, k=.004)                  # flames, and teeth between them
        else: v.extrude(c + d * .445, [(-.026, -.03), (.026, -.03), (.019, .026), (-.019, .026)], .013, np.stack([q, d, np.cross(q, d)], 1), rd=.004, k=.003)
    for r_, b in ((.377, .0105),):
        P = circ(c + n * .018, r_, n, 97)[:-1]; v.balls(P[::1], b, .002); v.balls(P + (0, 0, -.036), b, .002)
    for r_ in (.349, .405): band(v, c + n * .016, r_, n, .004, .006, k=.002); band(v, c - n * .016, r_, n, .004, .006, k=.002)
    v.stroke([c + (0, 0, .02), c + (0, -.01, .13)], .055, k=.01); return v

# ---------------------------------------------------------------------------------------------------------------- trunk
FC = A3(0, 3.430, 0)                                                        # furnace axis (along Z) and the plane of its mouth
FZ = .575
def chest(h=.0055):
    v = Vol((-.84, 2.99, -.80), (.84, 4.50, .74), h); n = A3(0, 0, 1)
    v.ell((0, 3.56, -.02), (.640, .46, .470), .0); v.ell((0, 3.30, -.01), (.500, .34, .400), .10); v.ell((0, 3.86, -.06), (.36, .20, .31), .08)
    for s in both: v.ell((s * .30, 3.745, .175), (.300, .215, .250), .07); v.ell((s * .44, 3.86, -.10), (.300, .190, .290), .10); v.ell((s * .36, 3.52, -.24), (.260, .34, .230), .09)
    v.ell((0, 3.50, -.40), (.085, .44, .10), .05, op=CUT); v.field(lambda X, Y, Z_: 3.185 - Y, k=.01, op=AND)
    v.lathe((0, 0, -.005), [(.455, 3.166), (.475, 3.176), (.475, 3.200), (.455, 3.214), (0, 3.214)], k=.006); beads(v, ring((0, 3.238, -.005), .470, .415), .0135, cling=False)
    v.lathe((0, 0, -.03), [(.285, 3.96), (.300, 3.99), (.285, 4.02), (.265, 4.03), (.255, 4.06), (0, 4.06)], k=.02); beads(v, ring((0, 4.000, -.03), .304), .0125, cling=False)
    # sockets the arms turn in
    for s in both:
        c = A3(s * .7534, 3.9195, -.1768); v.ell(c, (.262, .262, .262), .03); v.ell(c, (.226, .226, .226), .006, op=CUT); v.field(lambda X, Y, Z_, s=s: -(s * X - .775), k=.006, op=CUT); q = c * [0, 1, 1] + A3(s * .768, 0, 0); band(v, q, .246, (s, 0, 0), .020, .016, bead=.0098)
    # the furnace: a drum let into the breast, a wreath of petals, an iron throat behind
    c = FC + n * .40; v.lathe(c, [(.400, -.10), (.412, .020), (.392, .050), (.384, .085), (.366, .100), (0, .100)], n, k=.02); rivets(v, c + n * .046, .402, n, 24, .0115)
    a_ = T(0, 2 * pi, 25)[:-1]; D_ = np.stack([np.sin(a_), np.cos(a_), 0 * a_], 1); E_ = np.stack([np.sin(a_ + pi / 24), np.cos(a_ + pi / 24), 0 * a_], 1); petal_row(v, c + n * .084 + E_ * .360, E_ * .95 + n * .22, n * .95 - E_ * .22, .043, .092, .015, k=.004); petal_row(v, c + n * .098 + D_ * .366, D_ * .93 + n * .36, n * .93 - D_ * .36, .043, .088, .018, k=.004); beads(v, circ(c + n * .106, .357, n, 73), .0125, cling=False)
    v.lathe(c, [(.345, .05), (.345, .140), (.336, .150), (.322, .150), (.316, .140), (0, .14)], n, k=.004); v.lathe(c, [(.302, -.285), (.302, .30), (0, .30)], n, op=CUT, k=.004)
    for s in both:                                                                                   # hinge barrels for the doors
        for y in (.19, -.19): v.stroke([(s * .365, FC[1] + y - .052, .552), (s * .365, FC[1] + y + .052, .552)], .026, k=.004, sq=0); v.balls([(s * .365, FC[1] + y + .075, .552), (s * .365, FC[1] + y - .075, .552)], .018, .004)
    # griveyaka: the broad collar, three courses, and the three lamps that count the beat
    def collar(rx, rz, y0, dip, z0=-.03, n_=60, a0=-118, a1=118): a = np.radians(T(a0, a1, n_)); return v.cling(np.stack([np.sin(a) * rx, y0 - dip * np.cos(a * .78) ** 2, np.cos(a) * rz + z0], 1), 8)
    for rx, rz, y0, dip, w, b in ((.36, .33, 4.00, .070, .018, .0095), (.43, .42, 3.965, .105, .024, .0115), (.50, .50, 3.925, .145, .018, .0095)): P = collar(rx, rz, y0, dip); v.drape(P, w, .014, .004, sq=.35); N = v.normal(P, 3); beads(v, P + N * .004, b, k=.002)
    P = resample(collar(.545, .55, 3.885, .165, a0=-96, a1=96), .050)
    for p in P:
        if np.hypot(p[0], p[1] - FC[1]) < .47 and p[2] > .3: continue
        m = v.normal(p, 3)[0]; d = unit(A3(0, -1, 0) + m * m[1]); q = v.cling(np.stack([p + d * .078 * a for a in (0, .3, .6, .85, 1)])); v.stroke(q + v.normal(q, 3) * .006, np.array([.4, .85, 1, .7, .12]) * .0195, .012, v.normal(q, 3), k=.003)
    for i, x in enumerate((-.215, 0, .215)):
        p = A3(x, 3.872 - .022 * (abs(x) > .1), 0); z = v.snap([p + (0, 0, .7)], (0, 0, -1), .9)[0]; m = unit(v.normal(z, 6)[0] + (0, 0, 1.2)); v.lathe(z + m * .0, [(.102, -.03), (.106, .012), (.094, .032), (.080, .036), (0, .036)], m, k=.006); v.lathe(z, [(.070, .004), (.070, .08), (0, .08)], m, op=CUT, k=.002); beads(v, circ(z + m * .034, .088, m, 37), .0085, cling=False)
        GEMS[i] = (z + m * .006, m)
    # channavira: crossed chains over breast and back, and serpent-head clamps
    for s in both:
        for zz in (1, -1):
            P = spline([(s * .47, 4.02, .02 * zz), (s * .50, 3.90, zz * .33), (s * .47, 3.70, zz * .45), (s * .455, 3.52, zz * .46)] if zz > 0 else [(s * .47, 4.02, -.06), (s * .40, 3.90, -.42), (s * .22, 3.66, -.52), (-s * .05, 3.38, -.50), (-s * .25, 3.24, -.42)], 50); P = v.cling(P, 10); v.drape(P, .026, .014, .004, sq=.3); N = v.normal(P, 3); beads(v, P + N * .006, .0125, k=.002)
        p = v.cling([(s * .545, 3.42, .20)], 10)[0]; m = v.normal(p, 5)[0]; rosette(v, p, m, .085, petals=8, h=.05); tassel(v, p + m * .03 - (0, .07, 0), .11, .024, k=.004)
    for s in both:                                                                                   # ribs of the casting on the flanks, riveted
        for i in range(4): y = 3.62 - .088 * i; P = v.cling(np.stack([s * np.cos(np.radians(T(-52, 24, 16))) * .62, y - .03 * np.sin(np.radians(T(-52, 24, 16))), np.sin(np.radians(T(-52, 24, 16))) * .46], 1), 8); v.drape(P, .020, .012, .006, sq=.3); N = v.normal(P, 3); v.balls(P[[2, 7, 12]] + N[[2, 7, 12]] * .014, .010, .002)
    # the harness plates of the shield: three clasps down the spine
    for i, (y, w) in enumerate(((3.840, .165), (3.560, .185), (3.285, .160))):
        z = v.snap([(.10, y, -.79)], (0, 0, 1), .8)[0][2]; v.box((0, y, z - .012), (w, .072, .040), rd=.018, k=.012); v.box((0, y, z - .052), (w * .62, .052, .022), rd=.012, k=.004); v.lathe((0, y, z - .070), [(.062, 0), (.066, .014), (.050, .024), (0, .024)], (0, 0, -1), k=.003); v.lathe((0, y, z - .060), [(.040, 0), (.040, .08), (0, .08)], (0, 0, -1), op=CUT, k=.002)
        for s in both: v.balls([(s * w * .84, y + .04, z - .050), (s * w * .84, y - .04, z - .050)], .013, .002); v.drape(spline([(s * w, y, z), (s * .36, y + .012, z + .05), (s * .52, y + .02, z + .22)], 14), .030, .013, .006, sq=.3)
        CLASPS[i] = A3(0, y, z - .088)
    # two lotus-mouthed vents behind the shoulders let the steam go
    for s in both:
        P = spline([(s * .300, 3.80, -.36), (s * .345, 3.96, -.475), (s * .395, 4.10, -.545), (s * .440, 4.215, -.600)], 24); W = np.interp(T(0, 1, 25), [0, .35, .75, 1], [.070, .058, .050, .056]); v.stroke(P, W, k=.03); d = unit(P[-1] - P[-3]); e = P[-1]
        for i in (9, 15): band(v, P[i], W[i] + .004, P[i + 1] - P[i - 1], .010, .012, bead=.0062)
        v.lathe(e, [(.054, -.01), (.066, .02), (.090, .055), (.100, .070), (.088, .076), (0, .076)], d, k=.008); R = frame(d); q = T(0, 2 * pi, 11)[:-1]; D_ = np.sin(q)[:, None] * R[:, 0] + np.cos(q)[:, None] * R[:, 1]; petal_row(v, e + d * .012 + D_ * .056, d * .80 + D_ * .60, D_ * .80 - d * .60, .024, .090, .010, k=.003); v.lathe(e, [(.040, -.14), (.046, .02), (.076, .072), (.08, .10), (0, .11)], d, op=CUT, k=.004)
        VENTS[s] = (e + d * .05, d)
    np.savez(f'{TMP}/out/yantra_marks.npz', gems=np.array([np.stack(GEMS[i]) for i in range(3)]), clasps=np.array([CLASPS[i] for i in range(3)]), vents=np.array([np.stack(VENTS[q]) for q in (1, -1)]))
    return v
GEMS, CLASPS, VENTS = {}, {}, {}
def door(h=.0038):
    """Left half of the lotus grille, hinge at x = +.40. Molten light comes through the petals."""
    v = Vol((-.03, 3.07, .50), (.45, 3.79, .70), h); n = A3(0, 0, 1); c = FC + n * .588; a = np.radians(T(0, 180, 60)); arc_ = lambda r, z=0., k=1.: c + np.stack([np.sin(a) * r, np.cos(a) * r, 0 * a + z], 1)
    v.stroke(arc_(.290), .021, .020, n, k=.003, sq=.4); beads(v, arc_(.290, .019), .0085, cling=False); v.stroke(arc_(.196), .0100, .016, n, k=.003, sq=.3); v.stroke([c + (.014, .292, 0), c + (.014, -.292, 0)], .014, .020, n, k=.003, sq=.3); beads(v, np.stack([0 * T(0, 1, 30) + .014, T(FC[1] + .28, FC[1] - .28, 30), 0 * T(0, 1, 30) + c[2] + .019], 1), .0070, cling=False)
    for i in range(7):                                                                                # eight petals to the full lotus, outer row pierced between
        t = math.radians(12 + i * 26); d = A3(math.sin(t), math.cos(t), 0); q = A3(d[1], -d[0], 0); s_ = T(0, 1, 11); W = .045 * np.clip(np.sin(pi * (.12 + .84 * s_)) ** .7, .04, 1); P = c + d * (.190 + .100 * s_)[:, None] + n * (.010 + .012 * np.sin(s_ * pi))[:, None]; v.stroke(P, W, .009, n, k=.003); v.stroke(P[1:-1] + n * .008, .0055, .006, n, k=.002); v.stroke(P + n * .004, W * .6, .009, n, k=.002, op=CUT) if False else None
    for i in range(6): t = math.radians(15 + i * 30); d = A3(math.sin(t), math.cos(t), 0); s_ = T(0, 1, 11); W = .039 * np.clip(np.sin(pi * (.10 + .84 * s_)) ** .7, .04, 1); P = c + d * (.066 + .126 * s_)[:, None] + n * (.014 + .016 * np.sin(s_ * pi))[:, None]; v.stroke(P, W, .009, n, k=.003); v.stroke(P[1:-1] + n * .008, .0055, .006, n, k=.002)
    b = Vol(v.lo, v.hi, h); b.lathe(c, [(.078, -.018), (.082, .022), (.066, .040), (.040, .050), (0, .050)], n); rosette(b, c + n * .030, n, .070, petals=12, h=.03, layers=1); b.field(lambda X, Y, Z_: .004 - X, op=AND, k=.002); v.merge(b, k=.003); v.field(lambda X, Y, Z_: .002 - X, op=AND, k=.002)
    for y in (.19, -.19): v.stroke([c + (.262, y, 0), c + (.365, y, -.034)], .030, .012, n, k=.006, sq=.3); v.stroke([(.365, FC[1] + y - .047, .552), (.365, FC[1] + y + .047, .552)], .028, k=.003)
    v.stroke(arc((.062, FC[1], c[2] + .030), .034, -90, 270, n=24), .0085, n, k=.002) if False else None
    return v
def belly(h=.0055):
    v = Vol((-.56, 2.94, -.56), (.56, 3.23, .56), h); v.lathe((0, 0, 0), [(.330, 2.985), (.430, 2.985), (.462, 3.000), (.486, 3.050), (.486, 3.100), (.462, 3.132), (.430, 3.143), (.330, 3.143)], k=.004); v.lathe((0, 0, 0), [(.345, 2.9), (.345, 3.3), (0, 3.3)], op=CUT, k=.004)
    for y in (3.020, 3.122): band(v, (0, y, 0), .476, (0, 1, 0), .010, .012, k=.003)
    beads(v, ring((0, 3.071, 0), .494), .0165, cling=False, gap=2.25); return v
def waist(h=.0055):
    """The bearing he turns on: a toothed ring under a lotus moulding."""
    v = Vol((-.58, 2.72, -.60), (.58, 3.00, .56), h); c = A3(0, 0, -.02); v.lathe(c, [(.330, 2.765), (.440, 2.765), (.470, 2.780), (.470, 2.845), (.440, 2.862), (.440, 2.885), (.478, 2.900), (.492, 2.925), (.478, 2.950), (.430, 2.962), (.330, 2.962)], k=.003); v.lathe(c, [(.345, 2.6), (.345, 3.1), (0, 3.1)], op=CUT, k=.004)
    for i in range(44): a_ = i * 2 * pi / 44; d = A3(math.sin(a_), 0, math.cos(a_)); R = frame(d); v.extrude(c + d * .487 + (0, 2.812, 0), [(-.0215, -.034), (.0215, -.034), (.0215, .034), (-.0215, .034)], .026, R, rd=.005, k=.003)
    beads(v, ring(c + (0, 2.925, 0), .496), .0115, cling=False); return v
def neck(h=.0045):
    v = Vol((-.30, 3.99, -.34), (.30, 4.36, .30), h); c = A3(0, 0, -.022)
    for i, (y, r) in enumerate(((4.045, .232), (4.095, .218), (4.145, .206), (4.195, .197), (4.242, .190))): v.lathe(c + (0, y, .004 * i), [(r - .045, -.026), (r - .012, -.024), (r, -.010), (r, .010), (r - .012, .024), (r - .045, .026), (0, .026)], k=.002)
    v.lathe(c, [(.150, 4.02), (.150, 4.34), (0, 4.34)], k=.003)
    for s in both: v.stroke([(s * .150, 4.03, -.10), (s * .135, 4.30, -.09)], .024, k=.004)
    return v

# ---------------------------------------------------------------------------------------------------------------- hips and cloth of metal
SK = [(.500, 2.640), (.512, 2.56), (.548, 2.44), (.600, 2.31), (.660, 2.19), (.690, 2.125)]                 # the bell of the skirt (radius, height)
skr = lambda y: np.interp(-np.asarray(y, float), [-b for a, b in SK], [a for a, b in SK]); HC = A3(0, 0, -.045)
def _skirt(v, a0, a1, y1=2.125, off=0.):
    """Pleated plates between two angles (degrees from the front, + = his left), petals along the hem."""
    Q = spline([(r, y, 0) for r, y in SK], 40); g0, g1 = math.radians(a0), math.radians(a1)
    def f(X, Y, Z_):
        X = X - HC[0]; Z_ = Z_ - HC[2]; R = np.hypot(X, Z_); a = np.arctan2(X, Z_) % (2 * pi); r = np.interp(-Y.ravel(), -Q[::-1, 1][::-1], Q[:, 0]).astype(F)[None, :, None] + off; pl = .011 * np.abs(np.sin(a * 17)) ** .7 * ss(2.60, 2.50, Y); d = np.abs(R - r + .012 - pl) - .013
        am = (g0 + g1) / 2; da = (a - am + pi) % (2 * pi) - pi; e = (np.abs(da) - (g1 - g0) / 2) * R; return np.maximum(np.maximum(d * .93, e), np.maximum(y1 - Y, Y - 2.645))
    v.field(f, k=0.)
    for y, w, b in ((2.600, .020, .0105), (2.425, .013, 0), (2.160, .022, .0115)):
        r = float(skr(y)) + off + .010; P = circ(HC + (0, y, 0), r, (0, 1, 0), 40, a0 + .8, a1 - .8); N = unit_rows(P - HC - (0, y, 0)); v.stroke(P, w, .011, N, k=.004, sq=.35)
        if b: beads(v, P + N * .010, b, cling=False, k=.002)
    n_ = max(3, int(round((a1 - a0) / 9.2))); aa = a0 + (np.arange(n_) + .5) * (a1 - a0) / n_
    for a_ in np.radians(aa):
        d = A3(math.sin(a_), 0, math.cos(a_)); r = float(skr(2.13)) + off; p = HC + d * (r + .004) + (0, 2.140, 0); petal_row(v, [p], [unit(A3(0, -1, 0) + d * .32)], [unit(d + A3(0, .30, 0))], .046, .105, .016, k=.003)
        rosette(v, HC + d * (float(skr(2.305)) + off + .012) + (0, 2.305, 0), unit(d + A3(0, .3, 0)), .042, petals=8, h=.022)
def skirt(h=.0055):
    v = Vol((-.80, 1.99, -.82), (.80, 2.80, .66), h); _skirt(v, 79, 281)
    v.lathe(HC + (0, 0, 0), [(.380, 2.600), (.500, 2.620), (.520, 2.640), (.520, 2.735), (.500, 2.752), (.420, 2.758), (0, 2.758)], k=.004); v.lathe(HC, [(.455, 2.30), (.455, 2.700), (0, 2.700)], op=CUT, k=.004); v.lathe(HC, [(.44, 2.42), (.44, 2.66), (.36, 2.72), (0, 2.72)], k=.003); beads(v, ring(HC + (0, 2.640, 0), .524), .0095, cling=False); beads(v, ring(HC + (0, 2.738, 0), .524), .0095, cling=False)
    for s in both: v.ell((s * .351, 2.535, .003), (.262, .262, .262), .006, op=CUT)
    return v
def tasset(h=.0055):
    v = Vol((.02, 1.99, -.28), (.80, 2.68, .70), h); _skirt(v, 14.5, 77.5, off=.006); return v
def sash(h=.0055):
    """Front fall of the sash with its zigzag hem, the kirtimukha buckle and two swags that fly off the hips: cloth cast in bronze."""
    v = Vol((-.86, 1.14, -.46), (.86, 2.90, .76), h); n = A3(0, 0, 1)
    P = spline([(0, 2.66, .492), (0, 2.45, .545), (0, 2.20, .640), (0, 1.95, .672), (0, 1.68, .668), (0, 1.44, .650)], 50); N = v_norm(P, (1, 0, 0)); W = np.interp(T(0, 1, len(P)), [0, .15, .7, 1], [.085, .100, .122, .135]); v.stroke(P, W, .017, N, k=.003, sq=.3, ng=5, ga=.75)
    for s in both:
        for i in range(3): x = s * (.045 + .043 * i); q = spline([(x * .8, 2.30, .625), (x, 1.90, .688), (x * 1.06, 1.52 + .050 * i, .678), (x * 1.10, 1.335 + .052 * i, .660)], 24); v.stroke(q, (.020, .027, .029), .014, N[::2][:len(q)] if False else (0, .05, 1), k=.004, ng=1, ga=.35); v.balls(q[-1:] - (0, .012, 0), .0135, .004)   # swallow-tail folds
    q = spline([(0, 2.30, .640), (0, 1.90, .702), (0, 1.50, .694), (0, 1.24, .662)], 24); v.stroke(q, (.026, .034, .036), .018, (0, .05, 1), k=.004, ng=1, ga=.3); v.balls(q[-1:] - (0, .016, 0), .018, .004)
    for y in (2.02, 1.99): v.stroke([(-.118, y, .690), (0, y - .008, .700), (.118, y, .690)], .007, .010, n, k=.002)
    L = Loc(v, (0, 2.690, .540), np.eye(3), .140); mane(L, [(1.05, .12, .17, .5)], -125, 125); simha(L, jaw=False)
    for s in both:
        for k_, (dx, dy) in enumerate(((.13, .20), (.075, .29))): P = spline([(s * .06, 2.62, .60), (s * dx * 1.1, 2.62 - dy * .7, .630), (s * dx * .5, 2.60 - dy, .655), (0, 2.59 - dy * 1.08, .660)], 24); beads(v, P, .0105, cling=False, k=.003); v.stroke(P, .006, k=.004)
        rosette(v, (s * .455, 2.690, .250), unit(A3(s * .86, 0, .50)), .088, petals=10, h=.05)                # knot over the hip, loops and two tails that lift as he turns
        for k_, (a_, L_) in enumerate(((.10, .78), (.34, .64), (-.12, .56))):
            P = spline([(s * .47, 2.66, .22 - .05 * k_), (s * (.585 + .03 * k_), 2.50, .24 - .07 * k_), (s * (.665 + .05 * a_), 2.66 - L_ * .55, .235 - .10 * k_), (s * (.700 + .10 * a_), 2.66 - L_ * .82, .18 - .11 * k_), (s * (.765 + .05 * k_), 2.66 - L_, .14 - .13 * k_)], 40); t_ = T(0, 1, len(P)); N = np.stack([s * (.80 + .2 * np.sin(t_ * 9 + k_)), .15 + 0 * t_, .55 * np.cos(t_ * 7 + k_ * 2)], 1); v.stroke(P, np.interp(t_, [0, .2, .8, 1], [.030, .060, .075, .088]), .012, unit_rows(N), k=.004, sq=.3, ng=3, ga=.8)
            e = P[-1]; w = np.cross(unit(P[-1] - P[-4]), unit(N[-1])); [tassel(v, e + w * b * .07, .075, .017, k=.003) for b in (-1, 0, 1)]
        P = spline([(s * .44, 2.72, .27), (s * .53, 2.86, .36), (s * .62, 2.78, .33), (s * .52, 2.67, .28)], 20); v.stroke(P, .038, .011, (s * .5, 0, 1), k=.004, sq=.3, ng=2, ga=.7)
    return v
def v_norm(P, side): D = np.gradient(P, axis=0); N = np.cross(np.broadcast_to(np.asarray(side, float), D.shape), D); N = unit_rows(N); return np.where(N[:, 2:3] < 0, -N, N)

# ---------------------------------------------------------------------------------------------------------------- limbs (his left; the right is the mirror)
X, Y_ = A3(1, 0, 0), A3(0, 1, 0)
def along(v, o, axis, prof, k=.004, **kw): v.lathe(o, [(0, prof[0][1])] * 0 + [(r, t) for r, t in prof] + [(0, prof[-1][1])], axis, k=k, **kw)
def leafband(v, o, axis, t0, r, n, w, L, d=1, th=.013, rise=.18):
    """a ring of lotus petals lying along a limb, pointing down it (d 1) or up it (-1)"""
    a = unit(axis); R = frame(a); q = (np.arange(n) + .5) * 2 * pi / n; D_ = np.sin(q)[:, None] * R[:, 0] + np.cos(q)[:, None] * R[:, 1]; petal_row(v, np.asarray(o) + a * t0 + D_ * r, a * d + D_ * rise, D_ - a * d * rise, w, L, th, k=.003)
def pauldron(h=.0050):
    """Kirtimukha shoulder guard. It rides on the upper arm, so the face looks outward when the arm hangs."""
    c = j['upper_arm']; v = Vol(c + (-.36, -.24, -.40), c + (.56, .50, .52), h); n = unit(A3(.05, .78, .62)); u = unit(A3(-1, .05, .05)); R = frame(n, u); o = c + (.075, .035, .03)
    v.ell(o, (.355, .345, .345), R=R); v.ell(o - n * .02, (.325, .315, .325), .006, op=CUT, R=R); v.field(lambda X_, Y, Z_: -((X_ - o[0]) * n[0] + (Y - o[1]) * n[1] + (Z_ - o[2]) * n[2]) + .02, k=.006, op=AND)
    E = np.array([o + R[:, 0] * math.sin(a) * .345 + R[:, 1] * math.cos(a) * .335 + n * .028 for a in T(0, 2 * pi, 73)]); N = unit_rows(E - o); v.stroke(E, .026, .018, N, k=.004, sq=.35); beads(v, E + N * .014, .0120, cling=False)
    a = T(0, 2 * pi, 27)[:-1]; D_ = np.sin(a)[:, None] * R[:, 0] + np.cos(a)[:, None] * R[:, 1]; petal_row(v, o + D_ * .338 + n * .005, -n * .93 + D_ * .30, D_ * .95 + n * .30, .040, .105, .015, k=.003)
    L = Loc(v, o + n * .255 + R[:, 1] * .015, R, .205); mane(L, [(1.02, .17, .24, .5), (1.24, .16, .22, .5)], -118, 118); simha(L, jaw=False)
    return v
def upper_arm(h=.0050):
    c = j['upper_arm']; v = Vol(c + (-.24, -.24, -.24), c + (.97, .24, .24), h); L = j['forearm'][0] - c[0]; v.ell(c, (.205, .205, .205), .0); v.lathe(c, [(.095, .0), (.095, .66), (0, .66)], X, k=.006)
    for a in T(0, 2 * pi, 7)[:-1]: d = A3(0, math.cos(a), math.sin(a)); v.stroke([c + d * .140 + X * .12, c + d * .128 + X * .62], .016, k=.004); v.balls([c + d * .140 + X * .195], .022, .003)
    v.lathe(c, [(.100, .225), (.178, .230), (.196, .245), (.200, .300), (.192, .400), (.170, .500), (.160, .535), (.176, .548), (.180, .565), (.168, .580), (.100, .584)], X, k=.003)
    for t, r in ((.262, .204), (.470, .183)): band(v, c + X * t, r, X, .013, .014, bead=.0088)
    for i in range(9): a = i * 2 * pi / 9 + .35; d = A3(0, math.cos(a), math.sin(a)); rosette(v, c + X * .365 + d * .197, d, .052, petals=8, h=.026, up=X)
    leafband(v, c, X, .500, .168, 16, .027, .062, d=-1, th=.011)
    for s in both:                                                                                # the fork of the elbow hinge and its bearings
        v.extrude(c + X * (L - .07) + Y_ * s * .128, [(-.16, -.085), (.07, -.115), (.155, -.07), (.175, 0), (.155, .07), (.07, .115), (-.16, .085)], .024, np.stack([X, np.cross(Y_, X), Y_], 1), rd=.012, k=.006); lotus_cap(v, c + X * L + Y_ * s * .156, Y_ * s, .118, .050, petals=12, up=X)
    return v
def forearm(h=.0050):
    c = j['forearm']; v = Vol(c + (-.20, -.26, -.26), c + (.82, .26, .26), h); G = np.stack([X, np.cross(Y_, X), Y_], 1)
    v.lathe(c, [(.128, -.060), (.128, .060), (0, .060)], Y_, k=.003)
    for i in range(22): a = (i + .5) * 2 * pi / 22; d = X * math.cos(a) + A3(0, 0, 1) * math.sin(a); v.extrude(c + d * .140, [(-.0135, -.018), (.0135, -.018), (.0095, .018), (-.0095, .018)], .058, np.stack([np.cross(d, Y_), d, Y_], 1), rd=.004, k=.002)
    v.lathe(c, [(.085, .05), (.085, .80), (0, .80)], X, k=.006)
    v.lathe(c, [(.090, .185), (.176, .190), (.198, .205), (.206, .240), (.200, .300), (.190, .360), (.160, .500), (.138, .590), (.090, .595)], X, k=.003)
    for t, r, w in ((.214, .204, .015), (.560, .150, .012)): band(v, c + X * t, r, X, w, .014, bead=w * .62)
    leafband(v, c, X, .250, .203, 14, .039, .120, d=1, th=.014); 
    for t, r in ((.622, .122), (.655, .118), (.688, .114)): v.stroke(circ(c + X * t, r, X, 60), .0155, k=.002)                  # bangles
    beads(v, circ(c + X * .722, .108, X, 60), .0145, cling=False)
    P = spline([c + (.14, .232, 0), c + (.24, .245, 0), c + (.40, .214, 0), c + (.56, .165, 0)], 26); v.stroke(P, np.array([.55, .9, 1, .8, .08]) * .078, .018, Y_, k=.004); v.stroke(P + Y_ * .014, np.array([.3, .6, .7, .5, .05]) * .078, .012, Y_, k=.003); scroll_(v, P + Y_ * .018, .040, Y_)     # blade of the vambrace
    for s in both:
        q = c + A3(0, 0, s * .155); v.stroke([q + X * .10 + (0, -.09, 0), q + X * .21 + (0, -.09, 0)], .020, k=.004); v.stroke([c + X * .02 + A3(0, -.05, s * .09), q + X * .20 + (0, -.10, 0)], .014, k=.004)
    return v
def scroll_(v, P, r, n, k=.002):
    """a creeper winding along a path, a curl at every bend"""
    P = resample(np.asarray(P, float), .004); D = unit_rows(np.gradient(P, axis=0)); S = np.cross(np.broadcast_to(np.asarray(n, float), D.shape), D); m = len(P); t = np.arange(m) * .004; w = r * np.interp(t / t[-1], [0, .1, .75, 1], [.6, 1, .8, .1]); q = P + S * (np.sin(t * pi / (r * 2.1)) * w * .62)[:, None]; v.stroke(q[::4], r * .11, r * .12, n, k=k)
    for i in range(int(t[-1] / (r * 2.1))):
        a = int((i + .5) * r * 2.1 / .004)
        if a >= m: break
        sg = -1 if i % 2 else 1; c = P[a] - S[a] * w[a] * .22 * sg; u = spiral(c, w[a] * .52, w[a] * .10, 1.25, 0, D[a], S[a] * sg, n=22); v.stroke(u, r * .085, r * .11, n, k=k); v.balls([c], r * .15, k)
hj = j['hand']; HS = HAND['yantra']
def palm(h=.0038):
    v = Vol(hj + (-.15, -.16, -.24), hj + (.44, .18, .26), h); v.ell(hj, (.098, .098, .098), .0); band(v, hj, .100, X, .010, .008)
    for s in both: v.extrude(hj + (.03, .01, s * .104), [(-.02, -.055), (.07, -.045), (.10, 0), (.07, .045), (-.02, .055)], .014, np.eye(3)[:, [0, 1, 2]], rd=.008, k=.004); v.lathe(hj + (0, 0, s * .100), [(.060, 0), (.064, .018), (.046, .030), (0, .030)], (0, 0, s), k=.002)
    O = [(.070, -.095), (.110, -.150), (.240, -.186), (.335, -.180), (.362, -.090), (.372, .010), (.368, .110), (.330, .165), (.200, .170), (.100, .130), (.070, .080)]; v.extrude(hj + (0, .042, 0), spline(np.array([(a, -b, 0) for a, b in O + O[:1]], float), 44)[:-1, :2], .046, np.stack([X, A3(0, 0, -1), Y_], 1), rd=.030, k=.008)
    v.extrude(hj + (0, .088, 0), spline(np.array([(.10 + (a - .10) * .86, -b * .84, 0) for a, b in O + O[:1]], float), 44)[:-1, :2], .012, np.stack([X, A3(0, 0, -1), Y_], 1), rd=.010, k=.003); rosette(v, hj + (.205, .100, -.005), Y_, .082, petals=10, h=.036, up=X); beads(v, hj + np.array([(.205 + math.cos(a) * .098, .101, -.005 + math.sin(a) * .098) for a in T(0, 2 * pi, 49)]), .0068, cling=False)
    for f in ('index', 'middle', 'ring', 'pinky'): p = RIG_().pos(f'DEF-f_{f}.01.L'); v.stroke([p + (-.055, .050, 0), p + (-.005, .030, 0)], .030, k=.012); [v.lathe(p, [(.037, s * .026), (.037, s * .040), (.026, s * .046), (0, s * .046)][::s], (0, 0, 1), k=.002) for s in both]; v.balls([p + (-.05, .083, 0)], .014, .003)
    p = RIG_().pos('DEF-thumb.01.L'); v.ell(p + (-.01, .01, -.01), (.070, .055, .060), .025); return v
_RG = None
def RIG_():
    global _RG
    if _RG is None: import rig; _RG = rig.Rig('yantra')
    return _RG
def phalanx(h=.0022):
    """One finger segment: unit part, joint at the origin, along +X, knuckles up (+Y). Radius .034, length .120."""
    v = Vol((-.05, -.055, -.05), (.155, .055, .05), h); v.lathe((0, 0, 0), [(.033, -.024), (.033, .024), (0, .024)], (0, 0, 1)); v.stroke([(0, 0, 0), (.110, 0, 0)], .023, k=.004); v.lathe((0, 0, 0), [(.024, .030), (.034, .033), (.036, .042), (.034, .060), (.0315, .085), (.033, .092), (.033, .100), (.025, .104)], X, k=.002)
    v.stroke([(.030, .030, 0), (.055, .040, 0), (.090, .034, 0)], (.016, .022, .008), .008, Y_, k=.003); [v.lathe((0, 0, 0), [(.022, s * .022), (.022, s * .031), (.012, s * .036), (0, s * .036)][::s], (0, 0, 1), k=.001) for s in both]; return v
def fingertip(h=.0022):
    v = Vol((-.05, -.055, -.05), (.155, .055, .05), h); v.lathe((0, 0, 0), [(.031, -.022), (.031, .022), (0, .022)], (0, 0, 1)); v.stroke([(0, 0, 0), (.080, 0, 0), (.108, -.006, 0)], (.022, .029, .020), k=.004); v.stroke([(.055, .024, 0), (.085, .022, 0), (.118, .008, 0)], (.016, .019, .006), .006, (0.2, 1, 0), k=.0015); v.lathe((0, 0, 0), [(.024, .026), (.033, .029), (.033, .038), (.024, .041)], X, k=.002); [v.lathe((0, 0, 0), [(.020, s * .020), (.020, s * .029), (.010, s * .033), (0, s * .033)][::s], (0, 0, 1), k=.001) for s in both]; return v
def thigh(h=.0055):
    c = j['thigh']; D = A3(0, -1, 0); v = Vol(c + (-.27, -1.27, -.28), c + (.27, .23, .28), h); L = c[1] - j['shin'][1]; v.ell(c, (.205, .205, .205), .0); v.lathe(c, [(.115, 0), (.115, .96), (0, .96)], D, k=.006)
    v.lathe(c, [(.11, .150), (.185, .160), (.212, .180), (.226, .240), (.222, .400), (.196, .580), (.176, .700), (.172, .740), (.186, .756), (.190, .775), (.178, .792), (.11, .796)], D, k=.003)
    for t, r in ((.205, .228), (.690, .186)): band(v, c + D * t, r, D, .015, .015, bead=.0098)
    leafband(v, c, D, .235, .222, 16, .041, .120, d=1, th=.015); leafband(v, c, D, .665, .176, 16, .030, .070, d=-1, th=.012)
    for i in range(3): a = (i - 1) * .95; d = A3(math.sin(a), 0, math.cos(a)); P = [c + D * t + d * r for t, r in ((.40, .226), (.50, .214), (.58, .202))]; rosette(v, P[1], d, .060, petals=8, h=.032); v.stroke([c + D * .385 + d * .222, c + D * .425 + d * .222], (.004, .012), .008, d, k=.003)
    for s in both:
        v.extrude(c + D * (L - .06) + X * s * .150, [(-.100, .20), (-.125, -.02), (-.085, -.155), (0, -.185), (.085, -.155), (.125, -.02), (.100, .20)], .026, frame(X * s), rd=.012, k=.006); lotus_cap(v, c + D * L + X * s * .182, X * s, .132, .052, petals=12)
    return v
def knee(h=.0045):
    """Kirtimukha knee guard, swung on the shin."""
    c = j['shin']; v = Vol(c + (-.27, -.30, -.10), c + (.27, .33, .46), h); n = unit(A3(0, .10, 1)); R = frame(n); o = c + (0, .01, .0)
    v.ell(o, (.215, .270, .250), R=R); v.ell(o - n * .012, (.192, .247, .228), .004, op=CUT, R=R); v.field(lambda X_, Y, Z_: .085 - (Z_ - o[2]), k=.006, op=AND); E = np.array([o + X * math.sin(a) * .206 + Y_ * math.cos(a) * .258 + (0, 0, .088) for a in T(0, 2 * pi, 61)]); N = unit_rows(E - o - (0, 0, .088)); v.stroke(E, .016, .014, N, k=.003, sq=.3); beads(v, E + N * .010, .0088, cling=False)
    L = Loc(v, o + n * .172, R, .140); mane(L, [(1.02, .17, .24, .5), (1.22, .15, .2, .5)], -122, 122); simha(L, jaw=False); return v
def shin(h=.0055):
    c = j['shin']; D = A3(0, -1, 0); ax = j['foot'] - c; L = np.linalg.norm(ax); D = ax / L; v = Vol(c + (-.27, -1.14, -.36), c + (.27, .20, .30), h)
    v.lathe(c, [(.140, -.066), (.140, .066), (0, .066)], X, k=.003); 
    for i in range(24): a = (i + .5) * 2 * pi / 24; d = Y_ * math.cos(a) + A3(0, 0, 1) * math.sin(a); v.extrude(c + d * .152, [(-.0135, -.019), (.0135, -.019), (.0095, .019), (-.0095, .019)], .064, np.stack([np.cross(d, X), d, X], 1), rd=.004, k=.002)
    v.lathe(c, [(.098, .05), (.098, 1.10), (0, 1.10)], D, k=.006); v.lathe(c, [(.10, .215), (.180, .222), (.205, .240), (.222, .290), (.220, .370), (.196, .520), (.160, .700), (.140, .820), (.136, .860), (.10, .864)], D, k=.003)
    for t, r in ((.262, .220), (.835, .144)): band(v, c + D * t, r, D, .015, .014, bead=.0092)
    leafband(v, c, D, .300, .220, 14, .044, .130, d=1, th=.014)
    P = spline([c + D * .20 + (0, 0, .268), c + D * .33 + (0, 0, .262), c + D * .55 + (0, 0, .222), c + D * .80 + (0, 0, .160)], 30); v.stroke(P, np.array([.55, .95, 1, .7, .08]) * .092, .020, (0, .2, 1), k=.004); v.stroke(P + (0, .002, .014), np.array([.35, .7, .72, .45, .05]) * .092, .012, (0, .2, 1), k=.003); scroll_(v, P + (0, .004, .020), .050, unit(A3(0, .2, 1)))
    for t, r in ((.890, .134), (.925, .136)): v.stroke(circ(c + D * t, r, D, 60), .0175, k=.002)
    q = circ(c + D * .968, .142, D, 17)[:-1]; [v.stroke(circ(c + D * .955, .134, D, 60), .010, k=.002)]; [bell(v, p, .024, k=.002) for p in q]                                     # anklet of bells
    for s in both: q = c + A3(s * .075, 0, -.165); v.stroke([q + D * .10, q + D * .30], .026, k=.004); v.stroke([q + D * .02 + (0, 0, .06), q + D * .28], .015, k=.003); v.balls([q + D * .02 + (0, 0, .06)], .026, .003)
    return v
def foot(h=.0050):
    a = j['foot']; v = Vol((a[0] - .25, -.02, -.44), (a[0] + .25, .46, .46), h); v.ell(a, (.122, .122, .122), .0); v.lathe(a, [(.150, -.03), (.170, -.07), (.186, -.10), (.150, -.13)][::-1], Y_, k=.02)
    P = spline([(a[0], .150, -.20), (a[0], .155, -.06), (a[0], .130, .10), (a[0], .100, .285)], 20); v.stroke(P, np.interp(T(0, 1, 21), [0, .25, .6, 1], [.140, .165, .172, .190]), np.interp(T(0, 1, 21), [0, .4, 1], [.125, .135, .085]), Y_, k=.05); v.ell((a[0], .10, -.235), (.140, .115, .125), .05); v.box((a[0], .030, -.02), (.165, .030, .300), rd=.028, k=.02); v.field(lambda X_, Y, Z_: -Y, k=.004, op=AND)
    v.field(lambda X_, Y, Z_: np.hypot(Y - .045, Z_ - .330) - .078, lo=(a[0] - .25, -.02, .24), hi=(a[0] + .25, .15, .46), op=CUT, k=.004)
    E = np.array([(a[0] + math.sin(t) * .182, .034, -.03 + math.cos(t) * .318) for t in T(.52, 2 * pi - .52, 70)]); E = v.cling(E, 10) * [1, 0, 1] + [0, .036, 0]; v.stroke(E, .013, .012, None or unit_rows(E - (a[0], .036, -.03)), k=.004); beads(v, E + (0, .026, 0), .0090, cling=True)
    for s in both: P = v.cling(spline([(a[0] + s * .165, .10, -.12), (a[0] + s * .09, .22, .05), (a[0], .215, .13)], 16), 10); v.drape(P, .020, .012, .004, sq=.3); N = v.normal(P, 3); beads(v, P + N * .006, .0085, k=.002)
    p = v.cling([(a[0], .22, .12)], 10)[0]; rosette(v, p, v.normal(p, 4)[0], .068, petals=10, h=.036); P = v.cling(np.array([(a[0] + x * .17, .20, .225 - .05 * x * x) for x in T(-1, 1, 24)]), 10); N = v.normal(P, 3); v.stroke(P, .011, .011, N, k=.003); beads(v, P + N * .004, .0085); return v
def toes(h=.0045):
    a = j['toe']; v = Vol((a[0] - .24, -.02, .22), (a[0] + .24, .17, .60), h); v.field(lambda X_, Y, Z_: np.maximum(np.hypot(Y - .045, Z_ - .330) - .066, np.abs(X_ - a[0]) - .165), k=.0); v.box((a[0], .030, .385), (.160, .030, .055), rd=.026, k=.02); v.box((a[0], .062, .360), (.150, .030, .045), rd=.026, k=.02)
    for i, (x, r, z) in enumerate(((-.118, .058, .470), (-.038, .046, .492), (.030, .042, .482), (.092, .038, .462), (.146, .034, .432))):
        p = A3(a[0] + x, r * .95, z); v.stroke([p - (0, -.030, .105), p + (0, .012, -.035), p], (r * .88, r * .98, r), (r * .8, r * .95, r * .95), Y_, k=.010); v.stroke([p + (0, r * .88, -.018), p + (0, r * .72, .030), p + (0, r * .30, .050)], (r * .55, r * .62, r * .3), r * .16, unit(A3(0, 1, .5)), k=.002)
        v.stroke([p + (-r * .95, .012, -.062), p + (0, r * 1.0, -.062), p + (r * .95, .012, -.062)], .0075, k=.002)
    v.field(lambda X_, Y, Z_: -Y, k=.004, op=AND); return v

# ---------------------------------------------------------------------------------------------------------------- arms and armour he can lose
def weapon(h=.0052):
    """Halberd: haft along +Y, hand at the origin, edge towards +Z. A chakra set in the jaws of two makaras, a crescent in front, an elephant goad behind, a spear above."""
    v = Vol((-.36, -1.86, -.62), (.36, 3.16, .98), h) if False else Vol((-.34, -1.86, -.60), (.34, 3.18, .98), h); O = A3(0, 0, 0); c = A3(0, 2.20, .06)
    v.lathe(O, [(.030, -1.84), (.052, -1.74), (.066, -1.68), (.050, -1.62), (.042, -1.58), (.042, 1.60), (.050, 1.64), (.060, 1.70), (.060, 2.55), (.046, 2.62), (0, 2.62)], k=.004); leafband(v, O, Y_, -1.60, .046, 8, .022, .10, d=-1, th=.010, rise=.28)
    for y in (-1.20, -.62, .62, 1.10, 1.52): v.lathe(O + Y_ * y, [(.042, -.045), (.056, -.032), (.050, -.014), (.064, 0), (.050, .014), (.056, .032), (.042, .045)], k=.002); beads(v, ring(O + Y_ * y, .066), .0075, cling=False)
    a = T(0, 2 * pi * 22, 22 * 20); v.stroke(np.stack([np.sin(a) * .044, T(-.36, .42, len(a)), np.cos(a) * .044], 1), .0125, k=.004)                            # cord about the grip
    R = np.stack([A3(0, 0, 1), Y_, A3(-1, 0, 0)], 1); C2 = lambda P: np.array(P, float)
    o = c + (0, 0, .27); v.lathe(o, [(.290, -.034), (.300, -.022), (.300, .022), (.290, .034), (0, .034)], X, k=.003)                         # the wheel
    for s in both:
        v.lathe(o + X * s * .030, [(.252, -.02), (.252, .1), (0, .1)][::1], X * s, op=CUT, k=.003)
        for i in range(12): t = i * pi / 6; d = A3(0, math.cos(t), math.sin(t)); q = np.cross(X, d); v.stroke(spline([o + d * .06 + X * s * .016, o + d * .14 + q * .012 + X * s * .018, o + d * .255 + X * s * .016], 8), (.014, .020, .012), .012, X * s, k=.004)
        rosette(v, o + X * s * .030, X * s, .088, petals=10, h=.040); beads(v, circ(o + X * s * .036, .272, X, 61), .0105, cling=False); v.stroke(circ(o + X * s * .034, .244, X, 72), .006, k=.002)
    # crescent: a broad moon from horn to horn, thinned to an edge
    t = T(-82, 82, 60); O1 = np.array([(.70 * math.cos(math.radians(a)), .70 * math.sin(math.radians(a)) * 1.02) for a in t]); I1 = np.array([(.20 + .335 * math.cos(math.radians(a)), .64 * math.sin(math.radians(a))) for a in t[::-1]]); pl = np.concatenate([O1, I1]); b = Vol(v.lo, v.hi, h) if False else None
    oc = c + (0, 0, .13); v.field(lambda X_, Y, Z_: cres(X_, Y - oc[1], Z_ - oc[2]), lo=(-.10, 1.40, .10), hi=(.10, 3.00, .96), k=.004)
    for s in both:
        q = np.array([oc + (s * .030, math.sin(math.radians(a)) * .585, .07 + math.cos(math.radians(a)) * .475) for a in T(-64, 64, 50)]); v.stroke(q, .009, .010, X * s, k=.003); q = np.array([oc + (s * .030, math.sin(math.radians(a)) * .555, .10 + math.cos(math.radians(a)) * .395) for a in T(-58, 58, 50)]); beads(v, q, .0085, cling=False)
    # makaras above and below hold the wheel
    for s in both:
        b0 = c + (0, s * .345, .03); P = spline([c + (0, s * .50, -.01), b0 + (0, 0, .03), b0 + (0, -s * .045, .17), b0 + (0, s * .005, .27)], 16); v.stroke(P, (.062, .075, .058, .030), (.055, .066, .050, .028), X, k=.01); q = P[-1]; v.stroke(spline([q, q + (0, s * .05, .03), q + (0, s * .085, -.015), q + (0, s * .055, -.045)], 12), (.026, .010), k=.004)
        for e in both: v.balls([P[8] + X * e * .050 + (0, s * .024, 0)], .022, .004); v.balls([P[8] + X * e * .070 + (0, s * .026, .004)], .009, .002); v.stroke(spline([P[6] + X * e * .05, P[4] + X * e * .066 + (0, s * .03, -.02), P[1] + X * e * .058 + (0, s * .02, 0)], 10), (.014, .020, .004), .010, X * e, k=.003)
    # goad behind, spear above
    P = spline([c + (0, .06, -.04), c + (0, .10, -.20), c + (0, .02, -.345), c + (0, -.15, -.415), c + (0, -.315, -.36)], 30); v.stroke(P, np.interp(T(0, 1, 31), [0, .3, .75, 1], [.040, .060, .048, .004]), np.interp(T(0, 1, 31), [0, .5, 1], [.040, .030, .006]), np.cross(X, np.gradient(P, axis=0)), k=.012); [v.stroke(circ(P[i], .052, P[i + 1] - P[i], 40), .009, k=.003) for i in (6, 9)]
    v.field(lambda X_, Y, Z_: spear(X_, Y - 2.60, Z_), lo=(-.10, 2.50, -.20), hi=(.10, 3.18, .20), k=.006); leafband(v, O, Y_, 2.56, .050, 8, .026, .085, d=1, th=.010, rise=.45); band(v, (0, 2.55, 0), .066, Y_, .016, .014, bead=.0085)
    for s in both: tassel(v, (s * .066, 1.62, 0), .22, .030, k=.004)
    return v
def cres(x, y, z):
    """signed distance-ish of the moon blade: union of ellipse minus ellipse, lens section"""
    o = np.hypot(y / 1.02, z) - .700; i = .455 - np.hypot(y * .74, z - .02) ; d = np.maximum(o, i); e = np.clip(-o, 0, None); th = .004 + .030 * (1 - np.exp(-e / .045)); return np.maximum(np.maximum(d, -z + .02), np.abs(x) - th) * .8
def spear(x, y, z): t = np.clip(y / .54, 0, 1); w = .125 * np.interp(t, [0, .10, .30, .55, 1], [.35, .55, 1, .78, .0]); th = .036 * (1 - t * .85); e = np.abs(z) / np.maximum(w, 1e-4); return np.maximum(np.maximum(np.abs(z) - w, np.abs(x) - th * np.clip(1.02 - e, .06, 1)), np.maximum(-y, y - .54)) * .6
def shield(h=.0062):
    """A temple door he has taken with him. Centre at the origin, face +Z."""
    v = Vol((-.84, -1.34, -.22), (.84, 1.46, .32), h); n = A3(0, 0, 1); W, H = .700, 1.160
    O2 = np.array([(-W, -H), (W, -H), (W, .78), (.66, .90), (.52, 1.00), (.34, 1.06), (.20, 1.14), (.09, 1.28), (0, 1.40), (-.09, 1.28), (-.20, 1.14), (-.34, 1.06), (-.52, 1.00), (-.66, .90), (-W, .78)]); v.extrude((0, 0, 0), O2, .040, np.eye(3), rd=.014)
    bow = lambda P: P
    E = resample(np.column_stack([np.concatenate([O2, O2[:1]]), np.zeros(len(O2) + 1)]), .03); N = np.column_stack([-E[:, :2] / np.maximum(1e-6, np.linalg.norm(E[:, :2], axis=1))[:, None], 0 * E[:, 0]]); v.stroke(E * [.965, .972, 1] + (0, 0, .040), .036, .030, n, k=.004, sq=.35); beads(v, E * [.965, .972, 1] + (0, 0, .070), .0150, cling=False); v.stroke(E * [.85, .875, 1] + (0, 0, .040), .012, .018, n, k=.003, sq=.3)
    for s in both:                                                                                # jamb of lotus leaves, hinges on his left edge
        for y in np.arange(-1.02, .80, .092): petal_row(v, [(s * .664, y, .046)], [unit(A3(-s * 1., 0, .18))], [unit(A3(s * .18, 0, 1))], .043, .085, .015, k=.003)
    for y in (-.80, 0., .62): v.stroke([(-W - .028, y - .10, 0), (-W - .028, y + .10, 0)], .050, k=.006, sq=0); [v.stroke(circ((-W - .028, y + d, 0), .052, Y_, 40), .010, k=.002) for d in (-.07, 0, .07)]; v.stroke(spline([(-W, y, .050), (-.60, y, .070), (-.52, y, .066)], 10), (.050, .060, .010), .016, n, k=.004)
    # panels: two below, the great lotus-wheel in the middle, a lion mask with a ring above, pilasters at the sides
    for s in both:
        for y, hh in ((-.90, .145),): v.box((s * .265, y, .050), (.235, hh, .014), rd=.008, k=.003); v.box((s * .265, y, .062), (.205, hh - .03, .03), rd=.006, op=CUT, k=.003); rosette(v, (s * .265, y, .052), n, .100, petals=12, h=.050); [scroll_(v, [(s * .265 + e * .105, y - .095, .054), (s * .265 + e * .165, y, .054), (s * .265 + e * .105, y + .095, .054)], .036, n) for e in both]
        for y in np.arange(-.55, .72, .155): v.lathe((s * .575, y, .044), [(.034, 0), (.038, .016), (.026, .030), (0, .034)], n, k=.003)
    c = A3(0, -.14, .040); v.lathe(c, [(.520, 0), (.520, .018), (.500, .032), (.460, .036), (0, .036)], n, k=.004); v.lathe(c, [(.440, .022), (.440, .06), (0, .06)], n, op=CUT, k=.003); beads(v, circ(c + (0, 0, .036), .480, n, 97), .0140, cling=False)
    a = T(0, 2 * pi, 25)[:-1]; D_ = np.stack([np.sin(a), np.cos(a), 0 * a], 1); petal_row(v, c + D_ * .315 + (0, 0, .024), D_ + n * .10, n - D_ * .10, .043, .115, .018, k=.003); v.stroke(circ(c + (0, 0, .030), .306, n, 90), .012, k=.003)
    for i in range(16): t = (i + .5) * 2 * pi / 16; d = A3(math.sin(t), math.cos(t), 0); v.stroke(spline([c + d * .15 + n * .03, c + d * .21 + n * .036 + A3(d[1], -d[0], 0) * .010, c + d * .30 + n * .030], 8), (.013, .020, .010), .014, n, k=.004)
    v.ell(c + n * .030, (.155, .155, .085), .006); rosette(v, c + n * .102, n, .085, petals=12, h=.045); petal_row(v, c + D_[::2] * .060 + n * .100, D_[::2] * .80 - n * .60, n * .80 + D_[::2] * .60, .036, .090, .012, k=.003); v.stroke(circ(c + n * .034, .160, n, 60), .012, k=.003); beads(v, circ(c + n * .036, .176, n, 50), .0095, cling=False)
    L = Loc(v, (0, .735, .060), np.eye(3), .168); mane(L, [(1.05, .18, .26, .5), (1.28, .17, .24, .5)], -128, 128); simha(L, jaw=False); v.stroke([*circ((0, .575, .215), .098, n, 50)], .0165, k=.002)
    for s in both: P = spline([(s * .30, .60, .050), (s * .42, .68, .052), (s * .50, .80, .052), (s * .40, .90, .052), (s * .30, .92, .052)], 30); scroll_(v, P, .060, n)
    for y in (-.69, .43): v.stroke([(-.56, y, .046), (.56, y, .046)], .018, .016, n, k=.003, sq=.3); beads(v, [(-.55, y, .062), (.55, y, .062)], .0100, cling=False)
    # the back: iron straps and a grip
    for y in (-.62, .05, .62): v.box((0, y, -.050), (.64, .050, .018), rd=.008, k=.004); v.balls([(x, y, -.072) for x in T(-.58, .58, 7)], .018, .003)
    v.stroke(spline([(0, -.22, -.055), (0, -.18, -.16), (0, 0, -.185), (0, .18, -.16), (0, .22, -.055)], 20), .030, k=.008); return v

# part: sculptor, voxel, triangles, texel density, bone (None: see INST), mirrored onto the right side
PARTS = {'head': (head, .0042, 14800, 1.7, 'DEF-head', 0), 'halo': (halo, .0050, 3000, .8, 'DEF-head', 0), 'neck': (neck, .0045, 1200, .8, 'DEF-neck', 0), 'chest': (chest, .0055, 12500, 1.25, 'DEF-spine.003', 0), 'door': (door, .0036, 2200, 1.5, 'core_door_l', 1), 'belly': (belly, .0055, 1200, .8, 'DEF-spine.002', 0), 'waist': (waist, .0055, 2000, .8, 'DEF-spine.001', 0),
         'skirt': (skirt, .0055, 4800, .85, 'DEF-hips', 0), 'sash': (sash, .0055, 5000, .95, 'DEF-hips', 0), 'tasset': (tasset, .0055, 2200, .85, 'DEF-thigh.L', 1), 'pauldron': (pauldron, .0050, 3500, 1.1, 'DEF-upper_arm.L', 1), 'upper_arm': (upper_arm, .0050, 2300, .9, 'DEF-upper_arm.L', 1), 'forearm': (forearm, .0050, 2500, 1., 'DEF-forearm.L', 1), 'palm': (palm, .0038, 1100, 1., 'DEF-hand.L', 1),
         'phalanx': (phalanx, .0022, 140, 1., None, 1), 'fingertip': (fingertip, .0022, 130, 1., None, 1), 'thigh': (thigh, .0055, 2400, .85, 'DEF-thigh.L', 1), 'knee': (knee, .0045, 2500, 1.1, 'DEF-shin.L', 1), 'shin': (shin, .0055, 2900, .9, 'DEF-shin.L', 1), 'foot': (foot, .0050, 1300, .8, 'DEF-foot.L', 1), 'toes': (toes, .0045, 700, .8, 'DEF-toe.L', 1), 'weapon': (weapon, .0052, 5600, 1., 'weapon', 0), 'shield': (shield, .0062, 6800, .9, 'shield', 0)}
def lathe_strip(c, axis, prof, n=48, up=None, a0=0., a1=360.):
    """plain revolved strip: V N UV I; u runs round, v along the profile"""
    y = unit(axis); R = frame(y) if up is None else frame(y, up); a = np.radians(np.linspace(a0, a1, n + 1)); P = np.array(prof, float); m = len(P); D_ = np.sin(a)[:, None] * R[:, 0] + np.cos(a)[:, None] * R[:, 1]; V = (np.asarray(c, float) + D_[:, None, :] * P[None, :, :1] + y * P[None, :, 1:]).reshape(-1, 3); d = np.gradient(P, axis=0); nn = np.stack([d[:, 1], -d[:, 0]], 1); nn /= np.maximum(1e-9, np.linalg.norm(nn, axis=1, keepdims=True)); N = (D_[:, None, :] * nn[None, :, :1] + y * nn[None, :, 1:]).reshape(-1, 3)
    t = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]); UV = np.stack([np.repeat(a / (2 * pi), m), np.tile(t / t[-1], n + 1)], 1); i = np.arange(n)[:, None] * m + np.arange(m - 1)[None]; i = i.reshape(-1); I = np.concatenate([np.stack([i, i + 1, i + m], 1), np.stack([i + 1, i + m + 1, i + m], 1)]); k = np.cross(V[I[:, 1]] - V[I[:, 0]], V[I[:, 2]] - V[I[:, 0]]); f = (k * N[I[:, 0]]).sum(1) < 0; I[f] = I[f][:, ::-1]; I = I[np.linalg.norm(k, axis=1) > 1e-12]; return V, N, UV, I
def EXTRA(R):
    """what burns, and the belt from the shared trim sheet: [dict(mat, bone, V, N, UV, I)]"""
    out = []; n = A3(0, 0, 1); add = lambda mat, bone, g, **k: out.append(dict(mat=mat, part=mat, bone=bone, V=g[0], N=g[1], UV=np.asarray(g[2], float), I=np.asarray(g[3]).astype(np.int64), **k)); z = np.load(f'{TMP}/out/yantra_marks.npz'); S3, S2, S1 = 'DEF-spine.003', 'DEF-spine.002', 'DEF-spine.001'
    r = np.array([0, .06, .12, .18, .24, .305, .305, .305]); d = np.array([.455, .450, .438, .420, .402, .385, .46, .555]); V, N, UV, I = lathe_strip(FC, n, np.stack([r, d], 1), 40); rho = np.tile([0, .145, .29, .44, .59, .74, .87, 1.], 41) * .5; a = UV[:, 0] * 2 * pi; UV = np.stack([.5 + rho * np.sin(a), .5 + rho * np.cos(a)], 1); w = np.tile(np.arange(8) >= 6, 41); D_ = V - FC * [1, 1, 0]; D_[:, 2] = 0; N = np.where(w[:, None], -D_ / .305, n + .0 * N)
    f = (np.cross(V[I[:, 1]] - V[I[:, 0]], V[I[:, 2]] - V[I[:, 0]]) * N[I].mean(1)).sum(1) < 0; I[f] = I[f][:, ::-1]; add('furnace_slag', S3, (V, N, UV, I))
    strip = lambda g, k=3.: (g[0], g[1], np.stack([.06 + (g[2][:, 0] * k % 1.0001) * .0 + .88 * g[2][:, 0], .90 + .06 * g[2][:, 1]], 1), g[3])
    add('seam_slag', S2, strip(lathe_strip((0, 0, 0), Y_, [(.415, 3.135), (.415, 3.175)], 48))); add('seam_slag', S1, strip(lathe_strip((0, 0, -.01), Y_, [(.415, 2.952), (.415, 2.995)], 48))); add('seam_slag', 'DEF-neck', strip(lathe_strip((0, 0, -.018), Y_, [(.176, 4.030), (.162, 4.245)], 32)))
    for s in both:
        q = 'L' if s > 0 else 'R'; c = j['upper_arm'] * [s, 1, 1]; t = np.linspace(.13, -.13, 5); add('seam_slag', S3, strip(lathe_strip(c, X * s, np.stack([np.sqrt(.215 ** 2 - t ** 2), t], 1), 36)))
        for e in both: add('seam_slag', f'DEF-forearm.{q}', strip(lathe_strip(j['forearm'] * [s, 1, 1] + Y_ * e * .092, Y_, [(.085, -.022), (.085, .022)], 20))); add('seam_slag', f'DEF-shin.{q}', strip(lathe_strip(j['shin'] * [s, 1, 1] + X * e * .115, X, [(.100, -.039), (.100, .039)], 20)))
    V = np.array([(x, y, -.372) for y in (3.33, 3.76) for x in (-.07, .07)]); add('seam_slag', S3, (V, np.tile([0, 0, -1.], (4, 1)), np.array([(.1, .9), (.1, .96), (.9, .9), (.9, .96)]), np.array([[0, 2, 1], [1, 2, 3]])))
    for i in range(3):
        o = np.argsort(-z['gems'][:, 0, 0])[::-1][i]; p, m = z['gems'][o]; add(f'gem_{i + 1}', S3, lathe_strip(p - m * .004, m, [(0, .034), (.030, .029), (.052, .016), (.068, .0)], 24)); add(f'clasp_{i + 1}', S3, lathe_strip(z['clasps'][i] + A3(0, 0, .030), A3(0, 0, -1), [(0, .026), (.022, .020), (.040, .004)], 20))
    from clay import Vol; hv = Vol.load(f'{TMP}/vol/yantra_head.npz'); hv.D = np.asarray(hv.D, np.float32); zz = np.load(f'{TMP}/head.npz'); ex = (zz['J_eye.L'][0] - (zz['J_eye.L'][0] + zz['J_eye.R'][0]) / 2) * K_
    for s in both:
        u = np.linspace(-.86, .86, 15); x = s * (ex[0] + .0045 + u * .083); y = EYE[1] + ex[1] - .0082 - .0268 * (1 - np.abs(u) ** 2.2) + .007 * u; sn = lambda yy: hv.snap(np.stack([x, yy, 0 * x + .44], 1), (0, 0, -1), .5)[:, 2]; z1 = np.maximum(sn(y + .010), sn(y - .010)); hw = .0060 * np.sqrt(np.clip(1.02 - u * u, .05, 1)) + .002; V = np.concatenate([np.stack([x, y + hw, z1 - .0075], 1), np.stack([x, y - hw, z1 - .0065], 1)]); i = np.arange(14); I = np.concatenate([np.stack([i, i + 15, i + 1], 1), np.stack([i + 1, i + 15, i + 16], 1)]); I = I if np.cross(V[I[0, 1]] - V[I[0, 0]], V[I[0, 2]] - V[I[0, 0]])[2] > 0 else I[:, ::-1]; add('eye', 'DEF-head', (V, np.tile(n, (30, 1)), np.stack([np.tile((u + 1) / 2, 2), np.repeat([0., 1.], 15)], 1), I))
    # belt: one turn of the creeper scroll from the trim sheet (row 2), 4 m of sheet to 0.5 m of height
    g = lathe_strip(HC, Y_, [(.522, 2.652), (.530, 2.657), (.530, 2.721), (.522, 2.726)], 64, a0=180, a1=540); k = round(2 * pi * .53 * (.5 / .074) / 4 * 4) / 4; v = np.array([.995, .93, .07, .005]); UV = np.stack([(g[2][:, 0]) * k, 2 / 8 + np.tile(v, 65) / 8], 1); add('M_trim_bronze', 'DEF-hips', (g[0], g[1], UV, g[3]))
    for s in both:
        g = lathe_strip(j['thigh'] * [s, 1, 1], A3(0, -1, 0), [(.214 * 1.15, .606), (.2075 * 1.15, .656)], 40, a0=180, a1=540); UV = np.stack([g[2][:, 0] * 3., 4 / 8 + .25 * (g[2][:, 1]) / 8], 1); add('M_trim_bronze', f"DEF-thigh.{'L' if s > 0 else 'R'}", (g[0], g[1], UV, g[3]))
    return out
def hidden(n, C, Nn):
    """faces nobody sees (the inside of shells, sockets, backs): they get a third of the texels"""
    Nn = Nn / np.maximum(1e-12, np.linalg.norm(Nn, axis=1, keepdims=True)); z = np.zeros(len(C), bool); rad = lambda o: (Nn * (C - o)).sum(1) < 0
    if n == 'pauldron': return rad(j['upper_arm'] + [.075, .035, .03]) & (np.linalg.norm(C - j['upper_arm'] - [.075, .035, .03], axis=1) < .345)
    if n == 'knee': return rad(j['shin']) & (C[:, 2] < .30)
    if n in ('skirt', 'tasset', 'belly', 'waist'): q = (C - HC) * [1, 0, 1]; return ((Nn * q).sum(1) < -.35 * np.linalg.norm(q, axis=1)) | ((np.abs(Nn[:, 1]) > .9) & (n in ('belly', 'waist')))
    if n == 'sash': return (Nn[:, 2] < -.35) & (C[:, 2] > .30)
    if n == 'shield': return Nn[:, 2] < -.5
    if n == 'door': return Nn[:, 2] < -.6
    if n == 'chest': d = np.minimum(np.linalg.norm(C - j['upper_arm'], axis=1), np.linalg.norm(C - j['upper_arm'] * [-1, 1, 1], axis=1)); return (d < .236) | ((np.hypot(C[:, 0], C[:, 1] - FC[1]) < .307) & (C[:, 2] < .69) & (C[:, 2] > .05)) | ((Nn[:, 1] < -.85) & (C[:, 1] < 3.22))
    if n in ('thigh', 'upper_arm'): return np.linalg.norm(C - j[n], axis=1) < .212
    if n == 'foot': return Nn[:, 1] < -.9
    return z
def BONES(R):
    return [('core_door_l', 'DEF-spine.003', (.365, FC[1], .552)), ('core_door_r', 'DEF-spine.003', (-.365, FC[1], .552))]
def INST(n, R):
    """finger segments along their bones, sized to the gaps between joints"""
    out = []; W = dict(thumb=1.22, f_index=1.08, f_middle=1.10, f_ring=1.06, f_pinky=.94)
    for f, w in W.items():
        for k in (1, 2, 3):
            if (k == 3) != (n == 'fingertip'): continue
            nm = f'DEF-{f}.0{k}.L'; p = R.pos(nm); d = R.pos(f'DEF-{f}.0{k + 1}.L') - p if k < 3 else p - R.pos(f'DEF-{f}.02.L'); L = np.linalg.norm(d); d = d / L; up = unit(R.restR[R.ix[nm]][:, 0]) if f == 'thumb' else A3(0, 1, 0); up = unit(up - d * (up @ d)); B = np.stack([d, up, np.cross(d, up)], 1); w2 = w * (1. - .08 * (k - 1)); out.append((nm, B, p, (L / .120 if k < 3 else w2 * 1.02, w2, w2)))
    return out

STOUT = {'thigh': ((1.15, 1, 1.15), 'thigh'), 'shin': ((1.15, 1, 1.15), 'shin'), 'knee': ((1.15, 1.08, 1.12), 'shin'), 'foot': ((1.08, 1, 1.03), 'foot'), 'toes': ((1.08, 1, 1.03), 'foot'), 'upper_arm': ((1, 1.08, 1.08), 'upper_arm'), 'forearm': ((1, 1.08, 1.08), 'forearm')}              # a guardian stands on pillars: limbs thickened about their own bones
FOCUS = {'head': (np.array([0, 4.36, .20]), .24, 1.7)}
MATERIAL = 'yantra_bronze'; HEIGHT = 5.33
def _at(bone, off): 
    def f(R): m = np.eye(4); m[:3, 3] = R.pos(bone) + np.asarray(off, float); return m
    return f
RIGID = {'weapon': ('DEF-hand.R', _at('DEF-hand.R', (-.287, 0, 0))), 'shield': ('DEF-forearm.L', _at('DEF-forearm.L', (.46, 0, .30)))}
# colour, strength, base colour. The boss code drives the strengths; these are what an untouched file shows.
GLOW = {'furnace_slag': ((1., .36, .075), 5., (.03, .012, .006)), 'seam_slag': ((1., .30, .05), 3., (.02, .01, .006)), 'eye': ((1., .52, .18), 4., (.05, .03, .02)), **{f'gem_{i}': ((1., .48, .14), 2., (.20, .05, .015)) for i in (1, 2, 3)}, **{f'clasp_{i}': ((.35, .85, 1.), 2., (.03, .07, .08)) for i in (1, 2, 3)}}
GLOWTEX = {'furnace_slag': 'slag', 'seam_slag': 'slag'}; MATX = {}
def slag_texture(path, size=1024):
    """crust over molten bronze, polar: centre .0-.37 the pool, .37-.5 the throat wall, hot near the pool; the last rows are the plain glow of the seams"""
    from PIL import Image; y, x = np.mgrid[:size, :size].astype(np.float32) / size; r = np.hypot(x - .5, y - .5) * 2; a = np.arctan2(y - .5, x - .5); P = np.stack([x, y, 0 * x], -1).reshape(-1, 3); w = np.stack([fbm_arr((P * 1).astype(F), 5., 4, 3), fbm_arr((P + 7).astype(F), 5., 4, 4)], 1).reshape(size, size, 2); q = np.stack([x, y], -1) * 9 + w * 1.6; c = np.floor(q); rs = np.random.default_rng(3).random((16, 16, 2)); d1 = np.full((size, size), 9.); d2 = d1.copy()
    for i in (-1, 0, 1):
        for k in (-1, 0, 1): cc = c + [i, k]; o = rs[(cc[..., 0] % 16).astype(int), (cc[..., 1] % 16).astype(int)]; d = np.hypot(*(np.moveaxis(cc + o - q, -1, 0))); d2 = np.where(d < d1, d1, np.minimum(d2, d)); d1 = np.minimum(d1, d)
    crack = np.exp(-((d2 - d1) / .11) ** 1.3); heat = np.clip(1.15 - r * 1.1, 0, 1); n = fbm_arr(P.astype(F), 22., 4, 8).reshape(size, size); t = np.clip(crack * (.55 + .8 * heat) + .22 * heat ** 2 + .22 * n * heat + .05, 0, 1); wall = ss(.735, .75, r); t = t * (1 - wall) + wall * (.62 * np.exp(-(r - .74) / .11) + .05 + .05 * n); bar = y > .885; t = np.where(bar, .80 + .30 * fbm_arr((P * [6, 1, 1]).astype(F), 9., 3, 9).reshape(size, size), t); t = np.clip(t, 0, 1)
    R_ = np.clip(t * 1.5, 0, 1); G_ = np.clip(t ** 1.35 * 1.05, 0, 1); B_ = np.clip(t ** 2.2 * .9, 0, 1); im = np.stack([R_, G_, B_], -1); Image.fromarray((np.where(im < .0031, im * 12.92, 1.055 * np.maximum(im, 1e-6) ** (1 / 2.4) - .055) * 255).astype(np.uint8)).save(path)
TEXTURES = {'slag': slag_texture}

if __name__ == '__main__':
    import time; n, out = sys.argv[1:3]; kw = dict(a.split('=', 1) for a in sys.argv[3:]); fn, h0 = PARTS[n][:2]; h = float(kw.pop('h', h0 * 1.5)); t = time.time(); v = fn(h); print(n, v.n, round(time.time() - t, 1), 's'); views = [tuple(float(x) for x in w.split(':')) for w in kw.pop('views', '0:4,38:8,90:4,180:6').split(',')]; k2 = {}
    if 'zoom' in kw: k2['zoom'] = float(kw['zoom'])
    if 'center' in kw: k2['center'] = [float(x) for x in kw['center'].split(',')]
    sheet(v, out, views, size=tuple(int(x) for x in kw.get('size', '480x640').split('x')), **k2)
