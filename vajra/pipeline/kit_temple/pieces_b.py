"""Platforms, walls, doors, eaves, parapets, stairs, gateway arch."""
from tk import *
from parts import *
import sdf
rs = np.random.default_rng

# ---- adhishthana: upana, padma, kumuda, kantha, kapota, prati. o=0 is the face of the lowest course.
def adh_courses(m, back, top=True):
    """The plinth as (factory, bay length, chip point) per course; back = depth to the hidden face."""
    b = -back
    def upana(): return Prof(b, 0, m).to(0, 0).to(0, .135).to(-.035, .15).to(-.035, .195).to(b, .195)
    def padma(): p = Prof(b, .195, m).to(-.05, .195).to(-.05, .215); p.ogee(-.175, .37, 7, trim=PETAL).to(-.175, .395).to(b, .395); return p
    def kumuda(): p = Prof(b, .395, m).to(-.15, .395).to(-.15, .42).to(-.12, .42).arc(-.12, .635, .72, 8).to(-.15, .635).to(-.15, .66).to(b, .66); return p
    def kantha(): return Prof(b, .66, m).to(-.27, .66).to(-.27, 1.035, trim=ELEPH).to(b, 1.035)
    def kapota():
        p = Prof(b, 1.035, m).to(-.22, 1.035).to(-.22, 1.065).to(-.05, 1.09).to(-.022, 1.082).to(-.022, 1.12).arc(-.17, 1.275, .42, 7).to(-.19, 1.285).to(-.19, 1.305).to(b, 1.305); return p
    def prati(): p = Prof(b, 1.305, m).to(-.15, 1.305).to(-.125, 1.325).to(-.125, 1.47, trim=GEESE).to(-.11, 1.475).to(-.11, 1.50).to(b, 1.50); return p
    return [(upana, 1.0, (0, .13)), (padma, 1.5, None), (kumuda, 1.0, (-.06, .52)), (kantha, 1.5, None), (kapota, .75, (-.022, 1.09)), (prati, 1.0, (-.11, 1.50))]
def adh_extras(g, m, xs, M=None, k0=.27, kw=.30):
    """Kudus on the kapota and dwarf piers in the recess, at bay centres xs, for a face at z=0."""
    A = Geo(); k = kudu(kw, m, d=.075)
    for x in xs:
        if fine(1): A.put(k, T(x, 1.18, -.125) @ R('x', -.62))
        if fine(1) and (x + .375) % 1.5 < 1.49 and abs(x + .375) < 1.45 and len(xs) > 1: A.put(sweep(Prof(0, .66, m).to(0, .70).to(-.02, .71).to(-.02, .985).to(0, .995).to(0, 1.035), u_path(x + .375 - .055, x + .375 + .055, -k0, -k0 + .05), cc=.006, bev=.006, maxlen=3, tol=.004))
    g.put(A, M)

def plinth_3():
    g = Geo(); m = GRAN; rng = rs(5); D = 1.2
    for f, bl, lip in adh_courses(m, D if Q.lod else .75): g.put(course(f, -1.5, 1.5, .6, rng, bl=bl, lip=lip, chips=1, chip=.03))
    g.put(box(-1.5, 1.5, 0, 1.5, -.6, -.14, m, 0, skip='+z'))
    adh_extras(g, m, [-1.125, -.375, .375, 1.125], T(0, 0, .6)); return g

def plinth_corner():
    """Outer corner, 1.2 square: faces +Z and +X, butts a plinth_3 on its -X side and a quarter-turned one on its -Z side."""
    g = Geo(); m = GRAN; h = .6
    for f, _, _ in adh_courses(m, 1.2): g.put(sweep(f(), [(-h, h), (h, h), (h, -h)], maxlen=.6, ec=.010, cc=.014, uq=.25, caps=(True, True)))
    for M in (T(0, 0, h), R('y', pi / 2) @ T(0, 0, h)): adh_extras(g, m, [0.], M)
    return g

# ---- walls: 4.5 m, 3 m bays, pilaster at each quarter so neighbours pair up
WB = .5  # vedi height
def vedi(g, m, x0, x1, z=.40, rng=None):
    f = lambda: Prof(-.30, 0, m).to(0, 0).to(0, .12).to(-.02, .13).ogee(-.085, .235, 5, trim=SPETAL).to(-.085, .26).to(-.06, .27).to(-.06, .33).to(-.10, .345).to(-.10, .43).to(-.055, .445).to(-.055, .5).to(-.30, .5)
    g.put(course(f, x0, x1, z, rng or rs(3), bl=1.5, lip=(0, .12), chip=.025))
def crown(g, m, x0, x1, z=.40, rng=None, y=3.78):
    f = lambda: Prof(-.30, y, m).to(-.09, y).to(-.09, y + .03).to(-.05, y + .05).to(-.05, y + .10, trim=BEADS).to(-.10, y + .11).to(-.10, y + .485, trim=KIRTI).to(-.05, y + .50).to(-.05, y + .55).to(-.01, y + .60).to(-.01, y + .72).to(-.30, y + .72)
    g.put(course(f, x0, x1, z, rng or rs(4), bl=1.5, lip=(-.01, y + .60), chip=.025))
def wall_back(g, m, rng, holes=()):
    """Plain dressed inner face with plinth course, string and frieze."""
    B = Geo(); f = lambda: Prof(-.3, 0, m).to(.0, 0).to(.0, .32).to(-.03, .36).to(-.3, .36); g2 = lambda: Prof(-.3, 3.78, m).to(-.03, 3.78).to(-.0, 3.80).to(0, 3.90).to(-.03, 3.92).to(-.03, 4.30, trim=CREEP).to(0, 4.32).to(0, 4.5).to(-.3, 4.5)
    B.put(course(f, -1.5, 1.5, .35, rng, bl=1.0)); B.put(course(g2, -1.5, 1.5, .35, rng, bl=1.5)); field(B, m, -1.5, 1.5, .36, 3.78, .31, rng, [(-b, -a, c, d) for a, b, c, d in holes]); g.put(B, R('y', pi))
def field(g, m, x0, x1, y0, y1, z, rng, holes=(), ch=.44, bl=.8, dep=.08):
    """Ashlar field round rectangular holes (x0,x1,y0,y1)."""
    if not holes: g.put(ashlar(x0, x1, y0, y1, z, dep, m, rng, ch, bl)); return
    a, b, c, d = holes[0]
    if a > x0 + .01: g.put(ashlar(x0, a, y0, y1, z, dep, m, rng, ch, bl))
    if b < x1 - .01: g.put(ashlar(b, x1, y0, y1, z, dep, m, rng, ch, bl))
    if c > y0 + .01: g.put(ashlar(a, b, y0, c, z, dep, m, rng, ch, bl))
    if d < y1 - .01: g.put(ashlar(a, b, d, y1, z, dep, m, rng, ch, bl))
def core(g, m, holes=(), z0=-.29, z1=.21, y1=4.5):
    """Hidden rubble core that keeps the wall light-tight, with reveals."""
    l = Q.lod
    if holes: a, b, c, d = holes[0]; rects = [(-1.5, a, 0, y1), (b, 1.5, 0, y1), (a, b, d, y1)] + ([(a, b, 0, c)] if c > .01 else [])
    else: rects = [(-1.5, 1.5, 0, y1)]
    for r in rects: g.put(box(r[0], r[1], r[2], r[3], z0, z1, m, 0))
def wall_piers(g, m, xs, w=.30, z=.22, d=.13, h=3.28, trim=True):
    p = pilaster(w, d, h, m, trim=trim); [g.put(p, T(x, WB, z)) for x in xs]

def wall_3():
    g = Geo(); m = GRAN; rng = rs(11); vedi(g, m, -1.5, 1.5, rng=rng); crown(g, m, -1.5, 1.5, rng=rng); core(g, m); field(g, m, -1.5, 1.5, WB, 3.78, .25, rng); wall_piers(g, m, (-1.24, -.42, .42, 1.24), z=.24, d=.12); wall_back(g, m, rng); g.put(small_aed(m), T(0, WB + 1.05, .24)); return g
def small_aed(m, w=.46, h=1.3):
    """Vrittasphutita: a slim pilaster carrying a little pavilion, carved between the wall piers."""
    g = Geo(); g.put(pilaster(.15, .075, .80, m, trim=False)); k = Geo(); k.put(panjara(w * .92, .62, .10, m, mini=Q.lod > 0)); g.put(k, T(0, .78, 0)); g.put(pilaster(.10, .06, .72, m, trim=False), T(-.0, -.72, 0)) if False else None; return g

def wall_niche_3():
    """Devakoshtha: deep niche with its own pilasters, makara lintel and pavilion top. Left empty but for a lotus stand and a lamp ledge."""
    g = Geo(); m = GRAN; rng = rs(12); W, H, y0 = .95, 1.85, .92; hole = (-W / 2, W / 2, y0, y0 + H); vedi(g, m, -1.5, 1.5, rng=rng); crown(g, m, -1.5, 1.5, rng=rng); field(g, m, -1.5, 1.5, WB, 3.78, .25, rng, [hole]); wall_piers(g, m, (-1.24, 1.24), z=.24, d=.12)
    for r in ((-1.5, -W / 2, 0, 4.5), (W / 2, 1.5, 0, 4.5), (-W / 2, W / 2, y0 + H, 4.5), (-W / 2, W / 2, 0, y0)): g.put(box(*r, -.29, .21, m, 0))
    g.put(niche(W, H, .50, m, tile=NICHE), T(0, y0, .245)); g.put(frame(Prof(0, -.03, m).to(0, .02).to(.03, .02).to(.03, .04).to(.09, .04, trim=BEADS).to(.09, .015).to(.125, .015).to(.125, -.03) if False else Prof(.125, -.03, m).to(.125, .035).to(.10, .045).to(.035, .045, trim=ROPE).to(.03, .03).to(.0, .03).to(.0, -.04), W, H, .25, maxlen=1.0, bev=.005), T(0, y0, 0))
    for s in (-1, 1): g.put(pilaster(.20, .15, H + .06, m, trim=True), T(s * (W / 2 + .24), y0 - .02, .24))
    p = Prof(-.16, y0 - .20, m).to(-.03, y0 - .20).to(0, y0 - .16).to(0, y0 - .10, trim=BEADS).to(-.03, y0 - .09).to(-.03, y0 - .06).to(0, y0 - .05).to(0, y0 - .0).to(-.3, y0 - .0); g.put(sweep(p, u_path(-.86, .86, .24, .40), maxlen=2, bev=.006))
    # eave and shala crown over the niche
    y = y0 + H + .05; e = eave_prof(m, -.02, y, .13, .17, .035); e.to(-.05, y + .17); g.put(sweep(e, u_path(-.84, .84, .24, .33), maxlen=2, bev=.006)); [g.put(kudu(.17, m, segs=1), T(x, y + .10, .40) @ R('x', -.5)) for x in (-.55, 0, .55)] if fine(1) else None
    g.put(sweep(Prof(0, 0, m).to(0, .05).to(.02, .06).to(.02, .09).to(-.3, .09), u_path(-.62, .62, .24, .34), maxlen=2, bev=.005), T(0, y + .17, 0)); k = kudu(.62, m, d=.13); g.put(k, T(0, y + .40, .25)); [g.put(kudu(.30, m, d=.09, segs=1), T(s * .45, y + .33, .25)) for s in (-1, 1)]
    p = Prof(0, 0, m).to(.20, 0).to(.20, .04).arc(.13, .11, -.3, 3).to(.13, .13).arc(.21, .21, -.35, 4, trim=SPETAL).to(.21, .235).to(0, .235); g.put(lathe(p, 20, sm=45), T(0, y0, .03)); wall_back(g, m, rng); return g

def jali(w, h, nx, ny, t, m):
    """Pierced screen: octagon openings on a square net with small diamonds between, both faces and reveals modelled."""
    g = Geo(); cx, cy = w / nx, h / ny; N = 8; V, tr, wr = [], [], []; a = np.arange(N) * 2 * pi / N + pi / N; r = .40 * min(cx, cy); sq = np.array([(1, tan(pi / 8)), (tan(pi / 8), 1), (-tan(pi / 8), 1), (-1, tan(pi / 8)), (-1, -tan(pi / 8)), (-tan(pi / 8), -1), (tan(pi / 8), -1), (1, -tan(pi / 8))]) / 2
    if Q.lod == 2: return g.put(tilepatch(-w / 2, w / 2, 0, h, t / 2, m, JALI)).put(tilepatch(-w / 2, w / 2, 0, h, t / 2, m, JALI), R('y', pi))
    ce = .010 if Q.lod == 0 else 0
    for j in range(ny):
        for i in range(nx):
            c = np.array([-w / 2 + (i + .5) * cx, (j + .5) * cy]); o = c + sq * (cx, cy); n = c + r * np.stack([np.cos(a), np.sin(a)], 1) * (cx / min(cx, cy), cy / min(cx, cy)); n2 = c + (n - c) * (1 + ce / r); b = len(V)
            cor = c + np.array([(.5, .5), (-.5, .5), (-.5, -.5), (.5, -.5)]) * (cx, cy); zf = t / 2
            rows = [np.c_[o, np.full(8, zf)], np.c_[n2, np.full(8, zf)]] + ([np.c_[n, np.full(8, zf - ce)]] if ce else []) + [np.c_[n, np.full(8, -zf + ce)]] + ([np.c_[n2, np.full(8, -zf)]] if ce else []) + [np.c_[o, np.full(8, -zf)]]
            V += [r_ for R_ in rows for r_ in R_]; V += [(x, y, zf) for x, y in cor] + [(x, y, -zf) for x, y in cor]; k = len(rows); cb = b + k * 8
            for q in range(k - 1):
                for s in range(8): p0, p1 = b + q * 8 + s, b + q * 8 + (s + 1) % 8; tr += [(p0, p1 + 8, p1), (p0, p0 + 8, p1 + 8)]; wr += [1. if ce and q in (1, 3) else 0.] * 2
            for s in range(4): x0, x1 = 2 * s, 2 * s + 1; tr += [(b + x0, b + x1, cb + s), (b + (k - 1) * 8 + x0, cb + 4 + s, b + (k - 1) * 8 + x1)] ; wr += [0, 0]
    V, tr = np.array(V), np.array(tr)[:, ::-1]
    return g.add(V, tr, boxuv(V, tr), m, np.array(wr, float), 48.)

def wall_jali_3():
    g = Geo(); m = GRAN; rng = rs(13); W, H, y0 = 1.44, 2.16, 1.10; hole = (-W / 2, W / 2, y0, y0 + H); vedi(g, m, -1.5, 1.5, rng=rng); crown(g, m, -1.5, 1.5, rng=rng); field(g, m, -1.5, 1.5, WB, 3.78, .25, rng, [hole]); core(g, m, [hole]); wall_piers(g, m, (-1.24, 1.24), z=.24, d=.12); wall_back(g, m, rng, [hole])
    fr = lambda: Prof(.16, -.03, m).to(.16, .05).to(.13, .06).to(.055, .06, trim=CREEP).to(.05, .03).to(.0, .02).to(.0, -.28)
    for s in (0, 1): F = sweep(fr(), [(W / 2, 0, 0), (W / 2, H, 0), (-W / 2, H, 0), (-W / 2, 0, 0)], up=(0, 0, 1), closed=True, maxlen=1.2, bev=.006, cc=0); g.put(F, T(0, y0, .25) if s == 0 else T(0, y0, -.31) @ R('y', pi))
    g.put(jali(W + .01, H, 6, 9, .10, m), T(0, y0, 0)); p = Prof(-.1, 0, m).to(0, .02).to(.04, .05).to(.04, .11).to(-.1, .11); g.put(sweep(p, u_path(-.98, .98, .24, .34), bev=.006, maxlen=2), T(0, y0 - .28, 0)); e = eave_prof(m, 0, 0, .10, .14, .03).to(-.1, .14); g.put(sweep(e, u_path(-.95, .95, .24, .34), bev=.006, maxlen=2), T(0, y0 + H + .22, 0)); return g

def shakhas(g, m, w, h, z, bands, dep, y=0.):
    """Door jamb of parallel carved bands stepping back into the opening. bands: [(width, step, trim)] from the opening outward."""
    p = [(0., -dep)]; pr = Prof(0, -dep, m); zc = -dep + 0.; o = 0.; pr.to(0, bands[0][1])
    for i, (bw, zz, t) in enumerate(bands):
        if i: pr.to(o, zz)
        pr.to(o + bw, zz, trim=t, flip=False); o += bw
    pr.to(o, -.06); q = Prof(*pr.p[-1], m); pts = pr.p[::-1]; gr = pr.g[::-1]; q.p = pts; q.groups = pr.groups; q.g = [(a, 1 - c, 1 - b) for a, b, c in gr]; q.cv = [False] * len(pts); g.put(sweep(q, [(w / 2, y, z), (w / 2, y + h, z), (-w / 2, y + h, z), (-w / 2, y, z)], up=(0, 0, 1), maxlen=.9, bev=.005, cc=0, uq=.25)); return o

def door_3():
    """Doorway bay, clear opening 1.6 x 2.7: five-band jamb, moon-stone threshold, lintel with leaf crest and eave."""
    g = Geo(); m = GRAN; k = SCH; rng = rs(14); W, H = 1.6, 2.7; hole = (-W / 2, W / 2, 0, H); core(g, m, [hole], z0=-.29, z1=.21)
    for a, b in ((-1.5, -W / 2 - .02), (W / 2 + .02, 1.5)): vedi(g, m, a, b, z=.31, rng=rng); field(g, m, a, b, WB, 3.78, .25, rng)
    field(g, m, -W / 2 - .02, W / 2 + .02, H, 3.78, .25, rng); crown(g, m, -1.5, 1.5, rng=rng); shakhas(g, k, W, H, .30, [(.10, .0, CREEP), (.05, .035, BEADS), (.12, .02, LOTUS if False else PETAL), (.05, .06, ROPE), (.13, .035, CREEP)], .55)
    for s in (-1, 1): g.put(pilaster(.20, .12, 3.30, m), T(s * 1.36, WB - .02, .24))
    # lalata: crest block at the lintel centre, eave above
    g.put(kudu(.34, k, d=.09), T(0, H + .22, .335)); e = eave_prof(m, 0, 0, .16, .20, .04).to(-.12, .20); g.put(sweep(e, u_path(-1.28, 1.28, .20, .34), bev=.006, maxlen=1.3), T(0, H + .50, 0)); [g.put(kudu(.19, m, segs=1), T(x, H + .62, .44) @ R('x', -.5)) for x in (-.9, -.45, 0, .45, .9)] if fine(1) else None
    if fine(0): g.put(ribs([(-.02, 0), (.10, -.015)], .05, .03, np.linspace(-1.2, 1.2, 17), m, .34), T(0, H + .50, 0))
    g.put(sweep(Prof(0, 0, m).to(0, .10).to(-.02, .11).to(-.02, .16).to(-.6, .16), u_path(-1.1, 1.1, .2, .30), bev=.006, maxlen=1.5), T(0, H + .70, 0))
    B = Geo(); shakhas(B, k, W, H, .30, [(.12, .0, CREEP), (.05, .03, BEADS), (.14, .015, None)], .30); g.put(B, R('y', pi))
    # inner back face
    B = Geo(); [B.put(ashlar(a, b, 0, 3.78, .31, .08, m, rng)) for a, b in ((-1.5, -W / 2 - .28), (W / 2 + .28, 1.5))]; B.put(ashlar(-W / 2 - .28, W / 2 + .28, H + .28, 3.78, .31, .08, m, rng)); f = lambda: Prof(-.3, 3.78, m).to(-.03, 3.78).to(0, 3.80).to(0, 3.90).to(-.03, 3.92).to(-.03, 4.30, trim=CREEP).to(0, 4.32).to(0, 4.5).to(-.3, 4.5); B.put(course(f, -1.5, 1.5, .35, rng, bl=1.5)); g.put(B, R('y', pi))
    g.put(box(-W / 2 - .02, W / 2 + .02, 0, .035, -.36, .30, k, .012, chips=1, rng=rng)); return g # flush worn sill keeps the clear height

def door_grand():
    """Portal 6 x 7 x 1.6 with a clear 3.0 x 4.8 way: seven-band jamb, engaged round columns, makara lintel, pavilion storey on top."""
    g = Geo(); m = GRAN; k = SCH; rng = rs(15); W, H = 3.0, 4.8
    for a, b in ((-3, -W / 2), (W / 2, 3)):
        g.put(box(a, b, 0, 5.75, -.62, .50, m, 0)); f = lambda: Prof(-.3, 0, m).to(0, 0).to(0, .20).to(-.04, .22).ogee(-.13, .42, 6, trim=PETAL).to(-.13, .46).to(-.09, .47).arc(-.09, .66, .7, 6).to(-.13, .67).to(-.13, .74).to(-.17, .75).to(-.17, .86).to(-.12, .88).to(-.12, 1.0).to(-.3, 1.0)
        for M, s in ((T(0, 0, 0), 1), (R('y', pi), -1)):
            x0, x1 = (a, b) if s > 0 else (-b, -a); G2 = Geo(); G2.put(course(f, x0 + (0 if x0 < 0 else .62), x1 - (0 if x0 > 0 else .62), .78, rng, bl=1.0, lip=(0, .18))); G2.put(ashlar(x0, x1, 1.0, 5.2, .56 if s > 0 else .66, .08, m, rng, .5, .9)); g.put(G2, M)
        for x, z in ((a if a < 0 else b, 1),): g.put(quadpatch([(x, 0, .5), (x, 0, -.62), (x, 5.75, -.62), (x, 5.75, .5)] if x > 0 else [(x, 0, -.62), (x, 0, .5), (x, 5.75, .5), (x, 5.75, -.62)], m, nv=4))
    g.put(box(-W / 2, W / 2, H, 5.75, -.62, .5, m, 0)); shakhas(g, k, W, H, .60, [(.14, .0, CREEP), (.06, .04, BEADS), (.17, .02, PETAL), (.06, .08, ROPE), (.14, .05, GEESE), (.06, .10, DIAM)], .9); B = Geo(); shakhas(B, k, W, H, .66, [(.14, .0, CREEP), (.06, .04, BEADS), (.18, .02, PETAL)], .4); g.put(B, R('y', pi))
    p = Prof(.24, .0, m).to(.24, .16).to(.21, .18).to(.21, .5).to(.20, .52); p = rings(p, .12, 3); p.to(.185, .72).arc(.17, 2.35, -.03, 4, trim=None).to(.19, 2.37).to(.19, 2.46, trim=BEADS).to(.17, 2.48).to(.165, 3.0, trim=CREEP).to(.21, 3.02).to(.225, 3.04).to(.21, 3.06).to(.16, 3.08).arc(.16, 3.36, .62, 9).to(.15, 3.38).to(.15, 3.44).arc(.26, 3.60, -.3, 5, trim=SPETAL).to(.26, 3.63).to(.15, 3.63) # engaged columns
    c = lathe(p, 26, sm=38, bev=.005, uq=.5); a = square(Prof(.2, 3.63, m).to(.27, 3.63).to(.30, 3.68).to(.30, 3.80, trim=SPETAL).to(.30, 3.86).to(.1, 3.86), .28)
    for s in (-1, 1): g.put(c, T(s * 2.52, .80, .56)); g.put(a, T(s * 2.52, .80, .50)); g.put(box(s * 2.52 - .30, s * 2.52 + .30, 0, .82, .3, .80, m, .02, chips=1, rng=rng, trim={'+z': DIAPER}))
    f = lambda: Prof(-.3, 4.66, m).to(-.10, 4.66).to(-.06, 4.70).to(-.06, 5.075, trim=KIRTI).to(-.02, 5.10).to(-.02, 5.20).to(-.3, 5.20)
    for s in (-1, 1): g.put(sweep(f(), u_path(min(s * 2.07, s * 3), max(s * 2.07, s * 3), .4, .80), maxlen=2, uq=.25))
    p = Prof(-.3, 5.02, m).to(-.12, 5.02).to(-.10, 5.06).to(-.10, 5.20).to(-.3, 5.20); e = eave_prof(m, -.16, 5.20, .20, .42, .07).to(-.35, 5.62); g.put(course(lambda: eave_prof(m, -.18, 5.20, .18, .42, .07).to(-.5, 5.62), -3, 3, .80, rng, bl=1.0, lip=(0, 5.2), chip=.04)); g.put(course(lambda: Prof(-.3, 5.2, m).to(0, 5.2).to(.04, 5.24).to(.04, 5.40).to(0, 5.44).to(0, 5.6).to(-.3, 5.6), -3, 3, .72, rng, bl=1.5), R('y', pi)); g.put(ribs([(-.18, 5.20), (-.02, 5.165)], .07, .05, np.linspace(-2.85, 2.85, 29), m, .80)) if fine(0) else None
    for x in np.linspace(-2.4, 2.4, 5): g.put(kudu(.40, m, d=.10, segs=0 if fine(0) else 1), T(x, 5.42, .70) @ R('x', -.55)) if fine(1) else None
    g.put(kudu(.62, k, d=.16), T(0, H + .22 - .42 + .32, .70)); g.put(box(-3, 3, 5.6, 5.75, -.72, .52, m, .02))
    hh = 1.25; g.put(shala(2.0, 1.02, hh, m), T(0, 5.75, -.05)); [g.put(kuta(.96, hh, m), T(s * 2.46, 5.75, -.05)) for s in (-1, 1)]; [g.put(panjara(.55, .95, .3, m), T(s * 1.45, 5.75, .0)) for s in (-1, 1)]; [g.put(box(s * 1.45 - .5, s * 1.45 + .5, 5.75, 6.2, -.35, .1, m, .02)) for s in (-1, 1)]
    g.put(box(-W / 2 - .02, W / 2 + .02, 0, .04, -.72, .62, k, .015, chips=1, rng=rng)); return g

def cornice_3():
    """Chhajja: bearing block, ribbed soffit, drip lip, double-curved back and a row of kudus. Seats on a wall top; the eave overhangs to +Z."""
    g = Geo(); m = GRAN; rng = rs(21)
    f = lambda: Prof(-1.2, 0, m).to(-.62, 0).to(-.58, .03).to(-.58, .10, trim=BEADS).to(-.62, .11).ogee(-.50, .27, 5, inv=False, trim=SPETAL).to(-.50, .29).to(-.06, .20).to(-.0, .165).to(-.0, .235).to(-.035, .26).arc(-.40, .60, .40, 8).to(-.44, .61).to(-.44, .66).to(-.38, .67).to(-.38, .80).to(-1.2, .80)
    g.put(course(f, -1.5, 1.5, .6, rng, bl=1.0, lip=(0, .18), chip=.045, chips=2)); n = 15 if fine(0) else 8; g.put(ribs([(-.50, .288), (-.30, .247), (-.07, .200)], .075, .055, [-1.5 + (i + .5) * 3 / 15 for i in range(15)], m, .6)) if fine(0) else None
    if fine(1): [g.put(kudu(.34, m, d=.10), T(x, .42, .455) @ R('x', -.72)) for x in (-1.0, 0., 1.)]
    B = Prof(-.3, 0, m).to(-.05, 0).to(-.05, .10).to(0, .14).to(0, .28).to(-.04, .30).to(-.04, .55, trim=CREEP).to(0, .57).to(0, .8).to(-.3, .8); g.put(sweep(B, [(-1.5, 0, .6), (1.5, 0, .6)], maxlen=2, caps=(True, True)), R('y', pi)); return g

def parapet_3():
    """Hara: one kuta and one shala joined by a low screen, so repeats read kuta-shala-kuta-shala."""
    g = Geo(); m = GRAN; p = Prof(-.5, 0, m).to(0, 0).to(0, .11).to(-.03, .125).to(-.03, .17).to(-.5, .17); D = .5
    f = lambda: Prof(-1., 0, m).to(0, 0).to(0, .10).to(-.03, .115).to(-.03, .16).to(-.97, .16).to(-.97, .115).to(-1.0, .10).to(-1., 0); g.put(course(f, -1.5, 1.5, .5, rs(6), bl=1.0, lip=(0, .1), chip=.03)); f2 = lambda: Prof(-.62, .16, m).to(-.18, .16).to(-.18, .42, trim=DIAPER if False else None).to(-.13, .44).to(-.13, .52).to(-.67, .52).to(-.67, .44).to(-.62, .42).to(-.62, .16); g.put(course(f2, -1.5, 1.5, .4, rs(7), bl=1.5))
    g.put(kuta(.84, 1.24, m), T(-1.0, .16, 0)); g.put(shala(1.42, .86, 1.24, m), T(.5, .16, 0)); [g.put(panjara(.26, .52, .12, m, mini=True), T(x, .16, 0) @ R('y', s) @ T(0, 0, .20)) for x in (-.39, 1.36) for s in (0, pi)] if fine(1) else None; return g

def _stair(W, sides=False):
    g = Geo(); m = GRAN; rng = rs(int(W * 3)); n = 8; r = 1.5 / n; t = 2.7 / n; hw = W / 2
    if Q.lod == 2 and False: pass
    for i in range(n):
        y0, y1 = i * r, (i + 1) * r; z1 = 1.35 - i * t; z0 = -1.35 if Q.lod else max(-1.35, z1 - t - .10); k = max(1, round(W / 1.15)); ws = 1 + (rng.random(k) - .5) * .5; e = -hw + np.concatenate([[0], np.cumsum(ws / ws.sum())]) * W
        if Q.lod:
            if Q.lod == 2 and i % 2 == 0: continue
            zz = z1 if Q.lod == 1 else z1 + t; yy = y0 if Q.lod == 1 else y0 - r; g.put(quadpatch([(-hw, yy, zz), (hw, yy, zz), (hw, y1, zz), (-hw, y1, zz)], m, nu=max(1, int(W / 3)))); zb = z1 - t if Q.lod == 1 else z1 - t; g.put(quadpatch([(-hw, y1, zz), (hw, y1, zz), (hw, y1, zb), (-hw, y1, zb)], m, nu=max(1, int(W / 3)))); continue
        for a, b in zip(e, e[1:]):
            wear_ = .006 + .010 * rng.random(); x0, x1 = a + (.002 if a > -hw + .01 else 0), b - (.002 if b < hw - .01 else 0); P = Prof(-(z1 - z0), y0, m).to(-.022, y0).to(-.022, y1 - .045).to(0, y1 - .040).to(0, y1 - .012).to(-.012, y1 - .002).to(-.16, y1 - wear_).to(-.30, y1 - .001).to(-(z1 - z0), y1); s = sweep(P, [(x0, 0, z1 - .003 * rng.random()), (x1, 0, z1 - .003 * rng.random())], maxlen=.5, ec=.006, caps=(True, True), bev=.006)
            if rng.random() < .45: sd = rng.choice([-1, 1]); p = np.array([x1 if sd > 0 else x0, y1, z1]); nn = unit((sd * .7, .7, .8)); clip(s, nn, float(nn @ p) - .02 - .03 * rng.random(), m, at=p, rad=.25, bump=.004, rng=rng)
            g.put(s, uvoff=rng.random(2) * 5)
    L = 2.7; tr = np.array([(-1.35, 0), (1.35, 0)] + [q for i in range(n) for q in ((1.35 - i * t, (i + 1) * r), (1.35 - (i + 1) * t, (i + 1) * r))]); 
    for s in (-1, 1): et = earclip(tr); V = np.array([(s * (hw - .002), y, z) for z, y in tr]); P = V[et]; nn = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])[:, 0]; et = np.where((nn * s > 0)[:, None], et, et[:, ::-1]); g.add(V, et, boxuv(V, et), m)
    g.put(quadpatch([(hw, 0, -1.35), (-hw, 0, -1.35), (-hw, 1.5, -1.35), (hw, 1.5, -1.35)], m)); return g
def stair_3(): return _stair(3.)
def balustrade(m):
    """Hastihasta: the sloping rail of an elephant's trunk, ending in a scroll. x is thickness; runs from z=-1.35 (top) to 1.35 (foot)."""
    g = Geo(); w = .30; top = [(-1.35, 1.98), (-1.10, 1.98), (-.85, 1.86), (.35, .98), (.62, .80), (.85, .70)]; c = (.95, .40); poly = [(-z, y) for z, y in top + [(c[0] + .32 * cos(t), c[1] + .32 * sin(t)) for t in np.linspace(pi * .42, -pi * .36, sg(12, 5))] + [(1.16, 0), (-1.35, 0)]]; b = extrude(poly, -w, w, m, .016); g.put(b, R('y', pi / 2) @ np.eye(4)); g = Geo().put(g, S(1, 1, 1))
    if fine(1):
        t = np.linspace(0, 1, sg(18, 8)); an = pi * .5 - t * 2 * pi * 1.35; rr = .24 * (1 - .8 * t); P = [(z, y - .10) for z, y in top[:-1]] + [(c[0] + r * cos(q), c[1] + r * sin(q)) for q, r in zip(an, rr)]
        for s in (-1, 1): g.put(tube([(s * w, y, z) for z, y in P], np.concatenate([np.full(len(top) - 1, .035), np.linspace(.035, .02, len(t))]), m, 6, sm=70)); g.put(lathe(Prof(.07, 0, m).to(.07, .03).arc(0, .06, .4, 3), 12, sm=60), T(s * w, c[1], c[0]) @ R('z', -s * pi / 2))
        Q2 = np.array([(-w * .8, 1.985), (w * .8, 1.985)]); g.put(sweep(Prof(-w * .9, 0, m).to(-w * .9, .03).to(w * .9, .03).to(w * .9, 0), [(0, 1.98, -1.35), (0, 1.98, -1.10), (0, 1.86, -.85), (0, .98, .35), (0, .80, .62)], up=(0, 1, 0), maxlen=3, bev=.004)) if False else None
    return g
def stair_grand_9():
    """Nine-metre flight between trunk-scroll balustrades."""
    g = Geo(); g.put(_stair(8.4)); b = balustrade(GRAN); [g.put(b, T(s * 4.2, 0, 0)) for s in (-1, 1)]; return g

def kakshasana_3():
    """Extra piece: seat-back parapet, 3 x 1.1 x .9; bench inside (-Z), leaning back outside (+Z)."""
    g = Geo(); m = GRAN; rng = rs(8); f = lambda: Prof(-.9, .44, m).to(-.9, .345).to(-.86, .325).to(-.86, .07).to(-.9, .055).to(-.9, 0).to(-.18, 0).to(-.18, .10).to(-.21, .11).to(-.21, .36, trim=ELEPH).to(-.17, .38).to(-.17, .44).to(-.9, .44); g.put(course(f, -1.5, 1.5, .45, rng, bl=1.5, lip=(-.18, .1), chip=.03))
    back = lambda: Prof(-.30, .44, m).to(-.20, .44).to(-.055, .92, trim=NICHE if False else CREEP).to(-.075, .93).to(-.02, .95).arc(-.02, 1.08, .8, 5).to(-.10, 1.10).to(-.15, 1.08).to(-.155, .95).to(-.13, .92).to(-.30, .50).to(-.30, .44); g.put(course(back, -1.5, 1.5, .45, rng, bl=1.0, lip=(-.0, 1.0), chip=.03))
    if fine(1): [g.put(sweep(Prof(0, 0, m).to(0, .50), u_path(x - .045, x + .045, -.03, .03), maxlen=3, bev=0, tol=.001), T(0, .44, .25) @ R('x', atan2(.145, .48))) for x in np.linspace(-1.3125, 1.3125, 8)]
    return g
