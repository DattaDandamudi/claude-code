"""Row 1: gaja-pankti, four caparisoned elephants linked trunk to tail, with riders and attendants. 400 x 50 cm, moving +X."""
from carve import *
rng = np.random.default_rng(11)
X = 1.13  # frieze elephants are long in the barrel

def figure(sd, x, y, z, s=1., face=1, arms=((3, 4, 5, 7),), hair='bun', seated=True, lean=0., legs=None, name='man'):
    """A small carved person. (x,y) is the seat; s scales a 13 cm seated figure. arms: hand targets in local cm (near arm first)."""
    f = face
    def p(a, b, c): return (x + f * (a + lean * b) * s, y + b * s, z + c * s)
    sd.group(.9 * s)
    sd.stroke([p(0, .6, 0), p(-.15, 2.6, .1), p(.1, 4.9, .3)], [1.55 * s, 1.15 * s, 1.75 * s], name=name)       # pelvis, waist, chest
    sd.ell(p(-.1, 5.5, .2), (2.0 * s, .95 * s, 1.15 * s), rz=-6 * f, name=name)                                  # shoulders
    sd.stroke([p(.1, 6.2, .3), p(.25, 7.4, .4)], [.72 * s, .66 * s], name=name)                                 # neck
    if seated:
        sd.stroke([p(.2, .3, .9), p(3.0, .55, 1.6), p(3.7, -1.2, 1.7), p(3.4, -3.4, 1.4)], [1.15 * s, .95 * s, .72 * s, .5 * s], name=name)  # near leg over the side
        sd.stroke([p(3.3, -3.6, 1.5), p(4.6, -3.9, 1.5)], [.5 * s, .34 * s], name=name)
    elif legs:
        for L_ in legs: sd.stroke([p(*q) for q in L_], [1.15 * s, .85 * s, .72 * s, .5 * s, .42 * s][:len(L_)], name=name)
    for i, a in enumerate(arms):  # shoulder, elbow, hand
        zz = 1.1 if i == 0 else -.5; sh = (-.9 if i == 0 else 1.2, 5.6, zz * .7); hx, hy = a[2], a[3]
        sd.stroke([p(*sh), p(a[0], a[1], zz * 1.2), p(hx, hy, zz * 1.25)], [.72 * s, .55 * s, .42 * s], name=name); sd.ell(p(hx, hy, zz * 1.3), .55 * s, name=name)
    # head in three-quarter profile: skull, face wedge, nose, chin, ear, ornament
    sd.group(.42 * s)
    sd.ell(p(.2, 8.9, .5), (1.32 * s, 1.5 * s, 1.25 * s), name=name).ell(p(.72, 8.35, .75), (.95 * s, 1.15 * s, 1.0 * s), name=name).ell(p(1.72, 8.62, .85), (.36 * s, .42 * s, .4 * s), rz=-20 * f, name=name)
    sd.ell(p(1.3, 7.55, .8), (.5 * s, .36 * s, .5 * s), name=name).ell(p(1.52, 8.02, .85), (.32 * s, .16 * s, .4 * s), name=name).ell(p(1.35, 9.35, .95), (.5 * s, .2 * s, .5 * s), name=name)
    sd.ell(p(-.35, 8.6, 1.55), (.3 * s, .5 * s, .25 * s), name=name).ell(p(-.4, 7.7, 1.55), (.42 * s, .42 * s, .36 * s), name=name)
    if hair == 'bun': sd.ell(p(-1.1, 10.1, .5), (1.0 * s, .85 * s, .9 * s), rz=30 * f, name=name).ell(p(-.1, 9.95, .5), (1.3 * s, .75 * s, 1.25 * s), rz=14 * f, name=name)
    elif hair == 'crown':
        for k, (r, h) in enumerate([(1.38, 10.0), (1.25, 10.7), (1.02, 11.35), (.74, 11.95), (.42, 12.5)]): sd.ell(p(-.12 - .05 * k, h, .45), (r * s, .42 * s, r * .95 * s), name=name)
    elif hair == 'turban':
        for k in range(4): sd.stroke([p(-1.35, 9.6 + k * .42, .4), p(0, 9.95 + k * .36, 1.35 - k * .12), p(1.25, 9.75 + k * .32, .5)], .36 * s, name=name)
        sd.ell(p(-.1, 10.7, .4), (1.05 * s, .7 * s, 1.0 * s), name=name)
    return p

def elephant(v):
    """v: dict of pose and dress."""
    pt = Patch(-52, 0, 76, 50); sd = Sdf(); hy, hr = v.get('head', (0, 0)); T = lambda a, b, c: (a * X, b + 1.4, c)
    # far legs first so near ones overlap them
    ph = v['phase']
    def leg(hipx, kx, ky, ax, ay, fx, fy, z, r, far, nm):
        sd.group(1.2, .4 if far else 4.5); sd.stroke([T(hipx, 17, z * .7), T(kx, ky, z), T(ax, ay, z), T(fx, fy + 1.4, z), T(fx + .1, fy - 1.6, z)], np.array(r), name=nm)
        sd.ell(T(fx + .6, fy - .6, z + .1), (3.5 * (.88 if far else 1), 2.2, 3.1), name=nm)
        sd.group(.12, .25)
        for k in range(4): a = k * .62 - .55; sd.ell(T(fx + .6 + np.sin(a + .3) * 3.15 * (.9 if far else 1), fy - .75, z + .1 + np.cos(a + .3) * 2.85), (.72, .95, .5), name='nail')
    far = [([-10, -7.5, 10.4, -8.6, 6.4, -7.4, 2.6], [10, 12.6, 11.2, 13.6, 7.0, 14.9, 3.2]), ([-13, -16.6, 10.4, -19.0, 7.4, -18.0, 3.6], [11, 10.6, 10.5, 9.4, 6.6, 7.2, 3.1]), ([-10, -9.4, 10.6, -10.6, 6.6, -10.2, 2.6], [10.5, 14.4, 12.0, 16.6, 8.6, 17.4, 4.6]), ([-12, -15.0, 10.4, -17.0, 6.6, -16.4, 2.7], [11, 13.0, 11.4, 13.4, 7.2, 13.2, 2.7])][ph]
    near = [([-14, -13.6, 10.8, -16.4, 6.8, -15.6, 2.6], [8.5, 7.8, 10.8, 7.4, 6.6, 7.4, 2.6]), ([-13, -9.6, 10.8, -11.2, 6.8, -9.6, 2.6], [8.5, 10.4, 11.0, 11.8, 7.0, 13.0, 2.9]), ([-14, -14.4, 11.0, -17.8, 7.4, -17.4, 3.0], [8.5, 7.0, 10.8, 5.4, 6.8, 4.4, 2.6]), ([-13.5, -10.8, 10.8, -12.2, 6.8, -11.0, 2.6], [8.3, 8.2, 10.6, 7.8, 6.6, 7.6, 2.6])][ph]
    for q in far: leg(*q, .2, [4.6, 3.5, 3.0, 2.9, 3.2], True, 'legfar')
    sd.group(4.2, 1.6)
    sd.ell(T(-3, 22.2, 1.0), (16.2 * X, 11.0, 5.0), name='body').ell(T(-12.6, 21.8, 1.2), (8.2 * X, 10.6, 4.9), rz=-8, name='body').ell(T(7.8, 21.6, 1.5), (7.6 * X, 10.6, 4.9), rz=8, name='body').ell(T(-2, 17.0, 1.2), (12.5 * X, 6.6, 4.8), name='body')
    sd.ell(T(-2.5, 28.5, .8), (10.5 * X, 5.0, 4.0), name='body')
    H_ = lambda a, b, c: (T(a, b, c)[0], T(a, b, c)[1] + hy, c)
    for q, r in ((near[0], [6.4, 4.2, 3.35, 3.2, 3.6]), (near[1], [5.6, 4.1, 3.3, 3.2, 3.6])): leg(*q, 3.0, r, False, 'leg')
    # neck and head
    sd.group(3.0, 2.2); sd.ell(T(13, 24.6, 1.8), (7.0 * X, 8.6, 4.4), rz=-20, name='body')
    sd.group(1.9, 1.2)
    sd.ell(H_(19.6, 27.0, 3.0), (6.0 * X, 7.0, 4.0), rz=-12, name='head').ell(H_(17.8, 32.0, 2.9), (4.2 * X, 3.9, 3.5), rz=-10, name='head').ell(H_(23.0, 29.2, 3.6), (3.0 * X, 3.9, 3.1), rz=18, name='head')
    sd.ell(H_(20.8, 21.2, 3.0), (4.6 * X, 3.2, 3.2), rz=-22, name='head').stroke([H_(22.5, 20.2, 3.2), H_(25.2, 18.2, 3.2), H_(26.2, 16.9, 3.2)], [2.2, 1.3, .5], name='head')   # jaw, pointed lower lip
    sd.ell(H_(24.4, 23.6, 5.0), (2.4 * X, 2.0, 2.2), name='head')   # tusk socket swelling
    trunk = [H_(23.6, 26.4, 3.6)] + [(a, b, c) for a, b, c in v['trunk']]
    sd.stroke(trunk, np.r_[4.1, np.interp(np.linspace(0, 1, len(trunk) - 1), [0, .25, .6, 1], [3.7, 3.0, 2.1, 1.25])], n=64, name='trunk')
    pt.sdf(sd)
    # tusk with a ringed cap
    tl = v.get('tusk', 1.); tk = [H_(24.0, 23.2, 5.6), H_(27.6, 21.2, 7.0), H_(27.6 + 4.6 * tl, 21.4, 7.5), H_(27.6 + 8.6 * tl, 24.0, 7.2)]; tu = Sdf(); tu.group(.3); tu.stroke(tk, [1.45, 1.15, .92, .28], name='tusk')
    for a in (.30, .37, .72, .77): tu.stroke([spline(tk, 100)[int(a * 99)], spline(tk, 100)[int(a * 99) + 2]], np.interp(a, [0, .4, .75, 1], [1.8, 1.42, 1.02, .5]), n=2, name='ring')
    k_t = pt.like(); k_t.sdf(tu)
    # tail: starts high on the rump, swings back to the follower's trunk
    t2 = Sdf(); t2.group(.8, .6); tail = v['tail']; t2.stroke([(-20.5, 28.6, 1.6)] + list(tail), [2.6, 1.7, 1.15, .85, .7, .65, .6, .55][:len(tail) + 1], name='tail')
    tx, ty, tz = tail[-1]
    for j in range(11): a = (j - 5) / 5; t2.stroke([(tx + a * .2, ty + .6, tz), (tx + a * 1.0 - .3, ty - 2.2, tz + .5 - .35 * a * a), (tx + a * 1.5 - .1, ty - 4.8, tz + .4 - .4 * a * a), (tx + a * .7 + .3, ty - 7.0 + abs(a) * 1.3, tz)], [.36, .42, .36, .08], name='tuft')
    tp = pt.like(); tp.sdf(t2); base = pt.H.copy()
    # trunk rings: transverse creases that tighten towards the tip
    tr = spline(np.array(trunk)[:, :2], 160); D, S, Tl = pt.dist(tr, 5); mk = sd.mask('trunk') & (D < 4.6); Lt = np.linalg.norm(np.diff(tr, axis=0), axis=1).sum(); u = S / Lt
    ring = np.abs(np.sin(np.pi * (u ** .86) * 34 + .25 * np.sin(Tl * 1.7))); pt.add(k_t.H); mk &= pt.H <= k_t.H.clip(-1e6) + 1e9; mk &= k_t.H < -1e5; pt.H -= np.where(mk, .20 * (1 - ring) ** 2 * smooth(.04, .16, u), 0).astype(F)
    # skin folds: knees, flank, behind the elbow
    for a in ([(-12, 13), (-8, 12), (-5, 13.5)], [(-11, 15), (-6, 14), (-3, 15.6)], [(3.5, 14), (5.5, 12.6), (10, 12.8)], [(4, 16.2), (6, 14.6), (11, 14.6)]): pt.engrave([(x * X, y + 1.4) for x, y in a], .5, .22)
    for q in near:
        fx, fy, ax, ay = q[5], q[6], q[3], q[4]
        for k in range(5): yk = fy + 1.4 + 2.6 + k * 1.15; w = 2.9; xm = np.interp(yk - 1.4, [fy, ay, q[2]], [fx, ax, q[1]]) * X; pt.engrave([(xm - w, yk + .3), (xm, yk - .25), (xm + w, yk + .3)], .34, .13)
    # ear: a fluted fan, free edge scalloped
    ex, ey = H_(15.6, 31.0, 0)[:2]; nu, nv = 200, 240; uu = np.linspace(0, 1, nu)[None, :]; vv = np.linspace(0, 1, nv)[:, None]
    out = spline([(15.8, 32.6), (11.0, 33.6), (7.0, 30.6), (5.9, 25.2), (7.6, 19.6), (10.6, 15.8), (13.0, 15.2), (14.2, 17.4)], nv); inn = spline([(16.4, 32.0), (16.9, 28.6), (16.8, 25.0), (16.0, 21.0), (15.4, 18.6)], nv); out = out * [1, 1] + [0, 1.4 + hy]; inn = inn + [0, 1.4 + hy]; out[:, 0] *= X; inn[:, 0] *= X
    flap = v.get('ear', 0); fan = np.sin(vv * np.pi * 6.4 + uu * 1.5 + flap) + .25 * np.sin(vv * np.pi * 13 + flap); XY = inn[:, None, :] * (1 - uu)[..., None] + out[:, None, :] * uu[..., None]; XY[..., 1] += .35 * np.sin(vv * np.pi * 9) * uu ** 3
    Z = 6.6 + 1.5 * np.sin(np.pi * np.clip(uu * .92 + .12, 0, 1)) - .9 * uu ** 2 + 1.0 * fan * uu ** .8 * (1 - .45 * uu) + .10 * np.sin(vv * np.pi * 23 + 3 * uu) * uu + .55 * smooth(.90, .97, uu) * (1 - smooth(.985, 1., uu)) - 1.0 * smooth(.985, 1, uu)
    Z = Z - .9 * (1 - smooth(0, .10, vv)) * uu - .5 * smooth(.92, 1, vv); V = np.concatenate([XY, Z[..., None]], -1); ear = pt.like(); ear.grid(V); eh = ear.H.copy(); pt.add(ear.H)
    # eye: almond with double lids, brow line
    e = H_(22.6, 27.6, 0); pt.balls([e[:2]], .62, z=[pt.z([e[:2]])[0] - .1], squash=.9)
    for s_, l_ in ((1, .30), (-1, .22)): pt.tube([(e[0] - 1.35, e[1] + .05), (e[0], e[1] + s_ * .72), (e[0] + 1.3, e[1] - .15)], .26, .25)
    pt.balls([(e[0], e[1])], .2, sub=True, lift=.55)
    pt.engrave([(e[0] - 1.9, e[1] + .9), (e[0], e[1] + 1.55), (e[0] + 1.9, e[1] + .75)], .3, .22); pt.engrave([(e[0] - 1.6, e[1] - 1.0), (e[0] + .2, e[1] - 1.35), (e[0] + 1.6, e[1] - .9)], .28, .16)
    pt.engrave([H_(20.4, 19.9, 0)[:2], H_(23, 20.6, 0)[:2], H_(26, 19.4, 0)[:2]], .32, .5)  # mouth
    return pt, sd, dict(T=T, H=H_, eh=eh, tail=tp, trunk=tr, base=base, e=e)

def dress(pt, sd, k, v):
    """Caparison, ropes, bells, head ornaments."""
    T, H_ = k['T'], k['H']; q2 = lambda *a: [T(x, y, 0)[:2] for x, y in a]; h2 = lambda *a: [H_(x, y, 0)[:2] for x, y in a]; body = sd.mask('body') & (k['eh'] < -1e5)
    # jhul: saddle cloth with a scalloped, tasselled hem and a double jewelled border
    hem = v['hem']; x0, x1 = -11.8, 5.6; n = 7; hx = np.linspace(x0, x1, n * 8 + 1); sc = hem - .9 * np.abs(np.sin(np.linspace(0, np.pi * n, len(hx)))) ** .7
    poly = np.array(q2(*([(x0 + .6, 36), (x0 - .2, 27)] + list(zip(hx, sc)) + [(x1 + .2, 27), (x1 - .6, 36)])))
    D = pt.poly(poly); X_, Y_ = pt.X / X, pt.Y - 1.4; m = body * 1.; pat = v['cloth']
    if pat == 0: a = (X_ + Y_ * 1.0) / 2.7; b = (X_ - Y_ * 1.0) / 2.7; fa, fb = a - np.round(a), b - np.round(b); rr = np.hypot(fa, fb); P_ = .22 * (smooth(.40, .47, np.abs(fa)) + smooth(.40, .47, np.abs(fb))).clip(0, 1) + .26 * np.sqrt(np.clip(1 - (rr / (.24 + .05 * np.cos(4 * np.arctan2(fa, fb)))) ** 2, 0, 1))
    elif pat == 1: a = X_ / 2.4; b = Y_ / 2.4 + .5 * (np.floor(a) % 2); fa, fb = a - np.floor(a) - .5, b - np.floor(b) - .5; rr = np.hypot(fa, fb); th = np.arctan2(fb, fa); P_ = .3 * np.sqrt(np.clip(1 - (rr / (.30 + .10 * np.cos(6 * th))) ** 2, 0, 1)) + .16 * np.sqrt(np.clip(1 - ((rr - .44) / .05) ** 2, 0, 1))
    elif pat == 2: tri = np.abs((X_ / 2.9) % 1 - .5) * 2; b = (Y_ - 1 + tri * 1.5) / 2.5; fb = np.abs(b - np.round(b)); P_ = .26 * smooth(.20, .12, fb) - .1 * smooth(.05, .0, fb) + .26 * np.sqrt(np.clip(1 - (((X_ / 1.45) % 1 - .5) ** 2 * 2.1 + ((b % 1) - .5) ** 2 * 6.25) / .16, 0, 1))
    else: a = X_ / 3.4; b = Y_ / 3.4; fa, fb = a - np.floor(a) - .5, b - np.floor(b) - .5; P_ = .2 * smooth(.42, .48, np.maximum(np.abs(fa), np.abs(fb))) + .3 * np.clip(1 - (np.abs(fa) + np.abs(fb)) / .34, 0, 1)
    inner = smooth(2.3, 2.6, -D); border = smooth(.35, .6, -D) * (1 - smooth(1.9, 2.15, -D)); pat_h = P_ * inner - .18 * smooth(.0, .16, .16 - np.abs(-D - 2.25)) * 6 * 0 - .22 * np.exp(-((-D - 2.25) / .14) ** 2)
    folds = .16 * np.sin(X_ * 1.9 + .3 * np.sin(Y_ * .3)) * smooth(26, 13, Y_)
    pt.H += np.where(pt.H > -1e5, (.62 + pat_h + folds) * smooth(-.02, .3, -D) * m, 0).astype(F)
    bp = spline(poly[2:-2], 400, False); off = np.array(q2(*zip(hx, sc + 1.25))); pt.beads(off[1:-1], .40, 1.25, .1); inn = np.array(q2(*([(x0 + 1.05, hem + 1.3), (x0 + 1.0, 33)]))); pt.beads(inn, .36, 1.3, .1); pt.beads(np.array(q2((x1 - 1.05, hem + 1.3), (x1 - 1.0, 32))), .36, 1.3, .1)
    for i in range(n + 1):  # tassels
        cx, cy = T(x0 + (x1 - x0) * i / n, hem - .1, 0)[:2]
        if pt.z([(cx, cy - 1)])[0] < 0: continue
        pt.balls([(cx, cy)], .55, .5); pt.balls([(cx, cy - 1.0), (cx, cy - 1.7)], [.5, .62], .45, z=[pt.z([(cx, cy - .8)])[0]] * 2)
        for j in (-1, 0, 1): pt.tube([(cx + j * .16, cy - 1.9), (cx + j * .42, cy - 3.3)], .2, .3)
    # girth, breast band and crupper ropes, with bells
    def rope(p, r=.5, bells=0, br=1.05, bl=.5):
        P = np.array(p); pt.tube(P, r, .35, twist=2.6)
        if bells:
            Q = spline(P, bells + 2)[1:-1]
            for (bx, by) in Q[:, :2]: bell(pt, bx, by - br * .75, br, bl)
    rope(q2((-8.6, 34), (-9.0, 24), (-7.6, 12.0)), .42); rope(q2((3.6, 33), (3.6, 22), (2.0, 11.6)), .42)
    rope(q2((-11.5, 27.5), (-16, 26.0), (-20.6, 23.4)), .5, 3, .8)
    rope(q2((5.8, 26.5), (7.6, 17.5), (12.5, 13.6), (17.2, 14.4)), .55, 5, 1.15)
    pt.beads(np.array(q2((6.4, 28.4), (8.8, 19.6), (13.0, 16.0), (17.0, 16.6))), .42, 1.1, .3)
    # head: nettipattam (forehead plate) with bead swags, temple rosette, base band of the trunk
    hp = h2((17.4, 35.8), (20.6, 35.0), (23.8, 32.4), (26.0, 28.6), (26.6, 24.8), (24.4, 26.2), (22.4, 30.0), (19.6, 32.4), (17.2, 33.2)); D = pt.poly(spline(hp, 90, True)); hm = sd.mask('head') | sd.mask('trunk')
    pt.H += np.where(hm, .34 * smooth(0, .3, -D) + .0, 0).astype(F); pt.beads(np.array(h2((17.3, 33.0), (19.8, 32.2), (22.3, 29.8), (24.3, 26.0))), .34, 1.1, .35)
    for a, b, r in ((21.4, 33.2, .9), (23.8, 30.6, .8), (25.2, 27.6, .7), (19.0, 34.2, .75)):
        c = H_(a, b, 0)[:2]; pt.balls([(c[0] + np.cos(t) * r, c[1] + np.sin(t) * r) for t in np.arange(6) * np.pi / 3], r * .42, .25); pt.balls([c], r * .55, .4)
    pt.beads(np.array(h2((16.6, 30.2), (19.0, 25.2), (23.4, 22.6))), .3, 1.1, .35)
    tr = k['trunk']; seg = lambda u, w: (tr[int(u * 159)] + np.array([[-1], [1]]) * w * np.array([-(tr[min(159, int(u * 159) + 3)] - tr[int(u * 159)])[1], (tr[min(159, int(u * 159) + 3)] - tr[int(u * 159)])[0]]) / np.linalg.norm(tr[min(159, int(u * 159) + 3)] - tr[int(u * 159)]))
    for u in (.20, .235, .42, .455): w = np.interp(u, [0, .2, .5], [4.2, 3.5, 2.5]); pt.tube(seg(u, w), .34, .3)
    pt.beads(seg(.2175, 3.4), .3, 1.1, .3); pt.beads(seg(.4375, 2.5), .26, 1.1, .3)
    # anklets
    for q in v['ank']:
        c = T(*q, 0)[:2]
        for d, r in ((0, .42), (-.95, .3)): pt.tube([(c[0] - 3.7, c[1] + d + .25), (c[0], c[1] + d - .3), (c[0] + 3.7, c[1] + d + .25)], r, .3)
        pt.beads([(c[0] - 3.2, c[1] - 1.5), (c[0], c[1] - 2.0), (c[0] + 3.2, c[1] - 1.5)], .36, 1.15, .2)

def bell(pt, x, y, r, z_=0.5, z=None):
    """A temple bell seen from the side."""
    b = Sdf(); z0 = (pt.z([(x, y)])[0] if z is None else z); z0 = max(z0, 0)
    b.group(.16 * r); b.stroke([(x, y + .75 * r, z0 + .2 * r), (x, y + .35 * r, z0 + .2 * r), (x, y - .25 * r, z0 + .25 * r), (x, y - .7 * r, z0 + .3 * r)], [.32 * r, .62 * r, .72 * r, .95 * r], name='bell'); b.ell((x, y - .95 * r, z0 + .3 * r), (1.0 * r, .16 * r, .95 * r)).ell((x, y - 1.25 * r, z0 + .35 * r), .27 * r).ell((x, y + 1.0 * r, z0 + .2 * r), .28 * r)
    q = Patch(max(pt.x0, x - 2 * r), max(pt.y0, y - 2 * r), 0, 0, pt.ppc) if 0 else pt; p2 = pt.like(); 
    return pt.add(b.trace(p2))

def fig(pt, *a, ornaments=True, **kw):
    sd = Sdf(); p = figure(sd, *a, **kw); q = pt.like(); q.sdf(sd); s_ = a[3] if len(a) > 3 else kw.get('s', 1.)
    if ornaments:
        P = lambda *c: [p(x, y, 0)[:2] for x, y in c]
        q.beads(P((-1.5, 5.9), (-.2, 4.6), (1.5, 5.8)), .2 * s_, 1.05, .4); q.beads(P((-1.5, .9), (0, .55), (1.7, 1.0)), .24 * s_, 1.05, .4); q.tube(P((-1.35, 1.35), (0, 1.0), (1.45, 1.45)), .2 * s_, .3)
        q.balls(P((1.02, 9.0)), .24 * s_, .3); q.engrave(P((.6, 9.15), (1.05, 9.32), (1.5, 9.1)), .14 * s_, .12 * s_)
        q.beads(P((-.9, 9.75), (.4, 10.05), (1.35, 9.7)), .17 * s_, 1.05, .4)
    pt.add(q.H); return p
def pole(pt, a, b, r, z, knobs=()):
    sd = Sdf(); sd.group(.05); sd.stroke([(*a, z), (*b, z)], r, n=2)
    for u in knobs: c = np.array(a) + (np.array(b) - np.array(a)) * u; sd.ell((*c, z), (r * 1.9, r * 1.2, r * 1.9))
    pt.sdf(sd)
def parasol(pt, x, y, r, z, tilt=0, pole_to=None):
    """Royal parasol: ribbed dome, valance with pendants, finial."""
    if pole_to: pole(pt, pole_to, (x, y + .5), .38, z - .3, (.35, .6))
    u = np.linspace(-1, 1, 260)[None, :]; v = np.linspace(0, 1, 120)[:, None]; w = np.sqrt(np.clip(1 - (1 - v) ** 2.2, 0, 1)); ca, sa = np.cos(np.radians(tilt)), np.sin(np.radians(tilt))
    lx = u * r * w; ly = r * .62 * (1 - v ** 1.0) - .5 * np.abs(np.sin(u * np.pi * 4)) * smooth(.93, 1, v); lz = z + r * .42 * w * np.sqrt(np.clip(1 - u ** 2, 0, 1)) + .16 * np.abs(np.sin(np.arcsin(u) * 8)) * w
    pt.grid(np.stack([x + lx * ca - ly * sa, y + lx * sa + ly * ca, lz + 0 * lx], -1)); R = lambda a, b: (x + a * ca - b * sa, y + a * sa + b * ca)
    pt.beads([R(-r * .97, .55), R(0, .3), R(r * .97, .55)], .28, 1.05, .3); pt.beads([R(-r * .72, r * .28), R(0, r * .22), R(r * .72, r * .28)], .2, 1.1, .3)
    for i in range(9): a = -1 + i / 4; c = R(a * r * .96, -.7); pt.balls([c], .34, z=[z + r * .38 * np.sqrt(max(0, 1 - a * a * .9))]); pt.balls([R(a * r * .96, -1.35)], .24, z=[z + r * .38 * np.sqrt(max(0, 1 - a * a * .9))])
    f = Sdf(); f.group(.15); c = R(0, r * .62 + .3); f.ell((*c, z), .75).ell((*R(0, r * .62 + 1.15), z), .48).stroke([(*R(0, r * .62 + 1.3), z), (*R(0, r * .62 + 2.3), z)], [.3, .06], n=2); pt.sdf(f)
def banner(pt, x, y, L_, h, z, phase=0., split=True, face=-1):
    u = np.linspace(0, 1, 300)[None, :]; v = np.linspace(-1, 1, 160)[:, None]; hh = h * (.5 - .18 * u) * (1 - .0 * u); wave = np.sin(u * 7.5 + phase)
    X_ = x + face * u * L_ * (1 - (.22 * smooth(.6, 1, u) * (1 - np.abs(v)) if split else 0)); Y_ = y + v * hh + .5 * h * .28 * np.sin(u * 5 + phase) * u; Z_ = z + .75 * wave * u ** .6 + .3 * np.sin(u * 15 + v * 1.5) * u + .22 * smooth(.86, .9, np.abs(v)) - .12 * smooth(.8, .84, np.abs(v)) * (1 - smooth(.86, .9, np.abs(v)))
    pt.grid(np.stack(np.broadcast_arrays(X_, Y_, Z_), -1))
def howdah(pt, k, kind, z0=2.):
    T = k['T']; sy = 35.2; cx = T(-3.2, 0, 0)[0]; hw = 7.2
    b = Sdf(); b.group(.25); b.box((cx, sy - 1.2, z0 + .6), (hw + 1.2, 1.0, 3.6), .8).box((cx, sy + .2, z0 + .6), (hw + .3, .55, 3.7), .2)
    q = pt.like(); q.sdf(b); xs = np.linspace(cx - hw - .6, cx + hw + .6, 15); q.balls(np.stack([xs, np.full(15, sy - 1.2)], 1), .42, .4); pt.add(q.H, .6)
    rail = Sdf(); rail.group(.08); rh = 3.0 if kind != 2 else 1.2
    for i in range(9): x = cx - hw + i * hw / 4; rail.stroke([(x, sy + .5, z0 + 3.6), (x, sy + rh * .5, z0 + 3.6), (x, sy + rh, z0 + 3.6)], [.36, .22, .34], n=6); rail.ell((x, sy + rh * .5, z0 + 3.6), (.42, .3, .42))
    rail.box((cx, sy + rh + .25, z0 + 3.6), (hw + .5, .42, .5), .2)
    if kind == 0:   # pavilion with stepped roof
        P_ = Sdf(); P_.group(.15)
        for x in (cx - hw + .2, cx + hw - .2): P_.stroke([(x, sy, z0 + 3.0), (x, sy + 8.0, z0 + 3.0)], [.52, .42], n=8); [P_.ell((x, sy + y, z0 + 3.0), (.78, .34, .78)) for y in (3.9, 4.5, 7.2, 7.8)]
        for i, (w, y, h) in enumerate([(hw + 1.5, 8.6, .5), (hw + .2, 9.4, .45), (hw - 1.8, 10.15, .45), (hw - 3.6, 10.85, .4)]): P_.box((cx, sy + y, z0 + 1.2), (w, h, 3.2 - i * .45), .3)
        P_.ell((cx, sy + 11.7, z0 + 1.2), (1.5, .8, 1.5)).ell((cx, sy + 12.5, z0 + 1.2), (.5, .5, .5)); fig(pt, cx - .6, sy + .6, z0 + .6, .74, arms=((1.2, 3.2, 3.6, 5.0), (3, 3, 4, 1.6)), hair='crown')
        pt.sdf(P_); xs = np.linspace(cx - hw - 1.0, cx + hw + 1.0, 12); pt.balls(np.stack([xs, np.full(12, sy + 7.75)], 1), .36, z=np.full(12, z0 + 4.0)); pt.balls(np.stack([xs, np.full(12, sy + 7.1)], 1), .24, z=np.full(12, z0 + 4.0)); pt.balls(np.stack([xs, np.full(12, sy + 8.65)], 1), .3, .35)
    elif kind == 1:  # two warriors: bow and spear
        fig(pt, cx - 4.4, sy + .6, z0 + .2, .76, arms=((-2.4, 4.2, .2, 6.4), (2.6, 6.2, 4.6, 7.2)), hair='turban'); pole(pt, (cx - 7.6, sy + 1.4), (cx + 3.8, sy + 10.3), .24, z0 + 2.4); s_ = Sdf(); s_.group(.1); a = np.array([cx + 3.8, sy + 10.3]); d = np.array([.79, .61]); s_.stroke([(*a, z0 + 2.4), (*(a + d * 1.0), z0 + 2.4), (*(a + d * 2.6), z0 + 2.4)], [.3, .8, .06], zs=.5); pt.sdf(s_)
        fig(pt, cx + 2.6, sy + .6, z0 + .6, .8, arms=((-2.8, 5.2, .2, 6.3), (3.2, 5.9, 5.6, 6.1)), hair='bun'); g = cx + 7.4; pole(pt, (cx + 2.6, sy + 5.6), (g + 1.6, sy + 5.7), .17, z0 + 3.2)
        bw = Sdf(); bw.group(.05); bw.stroke([(g - 2.2, sy + 12.2, z0 + 2.4), (g - .2, sy + 10.8, z0 + 2.4), (g + .1, sy + 8, z0 + 2.4), (g - .6, sy + 5.6, z0 + 2.4), (g + .1, sy + 3.2, z0 + 2.4), (g - .2, sy + .6, z0 + 2.4), (g - 2.0, sy - .6, z0 + 2.4)], [.16, .34, .42, .32, .42, .34, .16]); pt.sdf(bw); pt.tube([(g - 2.2, sy + 12.2), (cx + 2.7, sy + 5.7), (g - 2.0, sy - .6)], .1, z_ if (z_ := .2) else 0, spline_=False)
    elif kind == 2:  # kettle drums and drummer
        for x in (cx - 3.9, cx + 4.0):
            d_ = Sdf(); d_.group(.6); d_.ell((x, sy + 2.0, z0 + 2.6), (2.9, 2.5, 2.2)).group(.1).ell((x, sy + 4.0, z0 + 2.4), (3.0, .5, 2.4)); pt.sdf(d_); pt.tube([(x - 2.8, sy + 3.5), (x, sy + 3.1), (x + 2.8, sy + 3.5)], .26, .3, twist=2.5)
            for j in range(7): xx = x - 2.4 + j * .8; pt.tube([(xx, sy + 3.2), (xx + .4 * (-1) ** j * .9, sy + .6)], .12, .3, spline_=False)
        fig(pt, cx + .1, sy + 1.4, z0 + .4, .82, arms=((-3.6, 5.2, -4.0, 8.4), (3.4, 5.6, 4.6, 8.0)), hair='turban'); pole(pt, (cx - 4.4, sy + 7.0), (cx - 2.2, sy + 10.9), .2, z0 + 1.6, (1,)); pole(pt, (cx + 5.0, sy + 7.2), (cx + 2.6, sy + 10.4), .2, z0 + 1.6, (0,))
    else:  # lady with a lotus, fan bearer behind
        fig(pt, cx - 4.6, sy + .6, z0 - .2, .72, arms=((1.6, 4.8, 3.6, 7.8), (2, 4, 3, 6)), hair='bun'); fig(pt, cx + 1.6, sy + .6, z0 + .7, .8, arms=((1.6, 3.4, 4.0, 6.0), (2.6, 2.6, 3.8, 1.2)), hair='crown'); parasol(pt, cx + .6, sy + 9.6, 5.0, z0 + .2, -6, (cx - 1.9, sy + 5.8))
        lo = Sdf(); lo.group(.12); lx, ly = cx + 5.2, sy + 5.9
        for a in (-50, -25, 0, 25, 50): t = np.radians(a); lo.ell((lx + np.sin(t) * .7, ly + np.cos(t) * .7, z0 + 1.9), (.32, .85, .4), rz=-a)
        pt.sdf(lo)
    if kind in (1, 3): pt.sdf(rail)

LEGS = [[(-.5, .4, .6), (-1.1, -4.2, .8), (-2.4, -7.4, .4), (-2.9, -9.6, .3), (-1.6, -10.1, .5)], [(.5, .4, .2), (1.9, -4.0, .2), (2.3, -7.4, 0), (2.6, -9.6, 0), (4.0, -10.0, .2)]]
def kilt(pt, p, s_):
    """Pleated dhoti over the thighs."""
    u = np.linspace(-1, 1, 160)[None, :]; v = np.linspace(0, 1, 120)[:, None]; w = 1.5 + 1.2 * v; P = [p(0, 0, 0)[0], p(0, 0, 0)[1]]; X_ = P[0] + (u * w * s_) + .2 * s_ * v; Y_ = P[1] + (.9 - 5.0 * v - .35 * np.abs(np.sin(u * 6))) * s_; Z_ = p(0, 0, 1.0)[2] + (.75 * np.sqrt(np.clip(1 - u * u, 0, 1)) + .16 * np.sin(u * 17 + v * 1.4) * v) * s_
    pt.grid(np.stack(np.broadcast_arrays(X_, Y_, Z_), -1))
def attendant(pt, kind, x):
    s_ = 1.06; y = 13.2; z = .7
    if kind == 0:    # spearman with a round shield
        pole(pt, (x + 5.2, 2.4), (x + 6.6, 41.5), .34, z + 1.2, (.55, .58, .95)); b = Sdf(); b.group(.1); b.stroke([(x + 6.65, 41.3, z + 1.2), (x + 6.75, 43.2, z + 1.4), (x + 6.9, 46.4, z + 1.2)], [.4, 1.15, .06], zs=.55); pt.sdf(b); pt.engrave([(x + 6.68, 41.6), (x + 6.88, 45.8)], .16, .16)
        p = fig(pt, x, y, z, s_, arms=((-2.0, 3.4, 1.0, 2.0), (3.4, 5.4, 5.2, 6.6)), hair='turban', seated=False, legs=LEGS); kilt(pt, p, s_)
        c = (x - 1.6, y + 1.6); sh = Sdf(); sh.group(.2); sh.ell((*c, z + 2.3), (3.7, 3.7, 1.1)); q = pt.like(); q.sdf(sh); t = np.arange(20) * np.pi / 10; q.balls([(c[0] + 3.0 * np.cos(a), c[1] + 3.0 * np.sin(a)) for a in t], .27, .35); q.tube([(c[0] + 2.4 * np.cos(a), c[1] + 2.4 * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 40)], .16, .3); q.balls([(c[0] + 1.35 * np.cos(a), c[1] + 1.35 * np.sin(a)) for a in np.arange(8) * np.pi / 4], .5, .1); q.balls([c], .75, .4); pt.add(q.H)
    elif kind == 1:  # parasol bearer leaning into the pole
        p = fig(pt, x, y, z, s_, arms=((2.4, 3.6, 4.0, 5.4), (3.2, 5.6, 4.3, 7.6)), hair='bun', seated=False, legs=LEGS, lean=.06); kilt(pt, p, s_); parasol(pt, x + 5.0, 38.6, 7.2, z + .6, 5, (x + 3.8, 9))
    elif kind == 2:  # standard bearer with a split banner; a calf walks at his side
        pole(pt, (x + 4.0, 5), (x + 5.4, 44.2), .36, z + .6, (.45, .97)); banner(pt, x + 5.2, 39.2, 15.5, 7.6, z + 1.5, .6, face=-1)
        f = Sdf(); f.group(.1); f.ell((x + 5.45, 45.2, z + .6), (.8, .8, .8)).stroke([(x + 5.45, 45.6, z + .6), (x + 5.5, 47.4, z + .6)], [.45, .06], n=3); pt.sdf(f)
        p = fig(pt, x, y, z, s_, arms=((2.2, 3.8, 4.4, 5.0), (3.2, 5.4, 4.6, 8.0)), hair='crown', seated=False, legs=LEGS); kilt(pt, p, s_)
    else:            # horn blower: the great curved kombu
        p = fig(pt, x, y, z, s_, arms=((2.6, 5.4, 4.6, 8.0), (3.0, 6.4, 5.2, 9.8)), hair='turban', seated=False, legs=LEGS, lean=-.05); kilt(pt, p, s_)
        hx, hy = p(1.9, 8.1, 0)[:2]; h = Sdf(); h.group(.1); C_ = [(hx, hy, z + 1.4), (hx + 3.2, hy + .3, z + 1.8), (hx + 7.0, hy + 4.0, z + 1.8), (hx + 7.6, hy + 10.4, z + 1.7), (hx + 4.0, hy + 15.6, z + 1.6), (hx - 2.0, hy + 17.6, z + 1.8)]; h.stroke(C_, [.28, .4, .62, .85, 1.15, 1.9], n=50); h.ell((hx - 3.0, hy + 17.7, z + 1.8), (.7, 2.7, 1.7), rz=6)
        q = spline(C_, 100)
        for u in (18, 36, 54, 72, 86): h.stroke([q[u], q[u + 1]], np.interp(u, [0, 40, 60, 80, 100], [.55, .9, 1.15, 1.45, 2.2]), n=2)
        pt.sdf(h); pt.engrave([(hx - 3.5, hy + 19.6), (hx - 3.35, hy + 17.7), (hx - 3.0, hy + 15.8)], .5, .9)

def calf(v, x):
    """A small elephant from the same rig, scaled."""
    pt, sd, k = elephant(v); return pt, k

VAR = [
    dict(phase=0, head=(0, .4), trunk=[(31.6, 20, 4.0), (34.2, 14.4, 4.0), (39, 10.8, 3.8), (45.5, 10.8, 3.4), (51.5, 14.6, 3.2), (55.6, 20.4, 3.6), (58.6, 25.4, 4.2), (61.4, 26.4, 4.4), (62.8, 23.8, 4.0)], hem=14.8, cloth=0, ank=[(-15.8, 5.4), (7.4, 5.4)], tusk=1., kind=0, ear=0.),
    dict(phase=1, head=(0, -1.2), trunk=[(31.0, 18.6, 4.0), (32.6, 12.2, 4.0), (37.0, 7.6, 3.8), (44.0, 7.0, 3.4), (50.6, 11.0, 3.2), (55.0, 18.0, 3.4), (57.6, 24.6, 4.0), (60.6, 27.0, 4.4), (62.8, 24.6, 4.0)], hem=16.2, cloth=1, ank=[(-10.4, 5.4), (12.4, 5.6)], tusk=1.25, kind=1, ear=1.4),
    dict(phase=2, head=(0, 1.0), trunk=[(33.0, 21.6, 4.0), (37.0, 17.0, 4.0), (42.4, 15.8, 3.8), (48.0, 18.0, 3.4), (52.4, 22.4, 3.4), (56.6, 26.8, 4.0), (60.4, 27.4, 4.4), (62.2, 24.6, 4.2)], hem=13.8, cloth=3, ank=[(-17.4, 5.8), (5.2, 5.4)], tusk=.7, kind=2, ear=2.6),
    dict(phase=3, head=(0, -.3), trunk=[(31.2, 19.6, 4.0), (32.8, 13.4, 4.0), (35.6, 8.4, 3.8), (41.4, 6.6, 3.4), (48.0, 9.4, 3.2), (52.0, 15.6, 3.2), (56.0, 21.6, 3.6), (59.6, 26.0, 4.2), (62.4, 25.8, 4.2), (62.8, 23.0, 4.0)], hem=15.4, cloth=2, ank=[(-11.4, 5.4), (7.6, 5.4)], tusk=1.1, kind=3, ear=4.)]
TAILS = [[(-22.5, 29.5, 2), (-27, 29.4, 2.4), (-32, 27.4, 3), (-37, 25.0, 3.6), (-41, 24.0, 3.8), (-43.6, 21.0, 3.4), (-44.2, 18.0, 3.2)], [(-22.5, 29.0, 2), (-26, 30.2, 2.4), (-31, 29.0, 3), (-36, 25.8, 3.6), (-40.6, 24.2, 3.8), (-43.8, 22.0, 3.4), (-44.8, 18.6, 3.2)]]
ATT = [44.5, 44.0, 43.0, 42.0]
def undergrowth(pt, i):
    """Shallow plantain and lotus sprays on the ground of the relief, behind everyone."""
    from flora import acanthus, bud, blossom
    s = 1 if i % 2 else -1; x = 63 + 2 * s
    acanthus(pt, [(x, 1.5), (x + 1.5 * s, 11), (x - 1.0 * s, 20), (x - 5.5 * s, 27)], 6.6, .1, .7, 7, cup=.25, lobez=.18); acanthus(pt, [(x - 1, 1.5), (x - 5, 7), (x - 11, 10.5), (x - 16, 9.0)], 4.8, .1, .6, 6, cup=.2, lobez=.15)
    y = [33, 35, 32, 34][i]; acanthus(pt, [(72, 27), (71, y + 2), (66, y + 8), (59, y + 10.5), (55, y + 7.5)], 5.6, .1, .7, 7, cup=.25, lobez=.18); acanthus(pt, [(28, 47.6), (32, 43.0), (38, 41.0), (42, 44.0)] if i != 1 else [(26, 47.6), (30, 43.0), (35, 41.4), (37.5, 44.0)], 4.4, .1, .5, 5, cup=.2, lobez=.15)
    bud(pt, 72.6, 37.0, 74, 6.2, .05) if i % 2 == 0 else blossom(pt, 72.8, 40.0, 3.8, .1, 8, 1, rise=.5)
    acanthus(pt, [(-26.5, 47.4), (-25.5, 42.5), (-21.5, 40.0), (-18.6, 42.6)], 3.8, .1, .5, 5, cup=.2, lobez=.15)
def one(i):
    v = dict(VAR[i], tail=TAILS[i % 2]); pt, sd, k = elephant(v); base = pt.H.copy(); dress(pt, sd, k, v); T = k['T']
    back = pt.like(); howdah(back, k, v['kind'], 1.7)
    fig(back, T(10.3, 0, 0)[0], 33.0 + v['head'][1] * .3, 2.6, .86, arms=((2.6, 3.2, 5.2, 4.2), (3, 5, 5.6, 5.0)), hair='turban' if i % 2 else 'bun', lean=.08)   # mahout with goad
    mx, my = T(10.3, 0, 0)[0] + 5.2 * .86, 33.0 + 4.2 * .86; pole(back, (mx - 1.6, my - 1.8), (mx + 2.6, my + 4.4), .2, 3.9); g = Sdf(); g.group(.05); g.stroke([(mx + 2.4, my + 4.2, 3.9), (mx + 3.8, my + 4.6, 3.9), (mx + 4.0, my + 3.2, 3.9), (mx + 3.3, my + 2.8, 3.9)], [.26, .26, .2, .06]); back.sdf(g)
    # the animal overlaps the riders' legs only where it stands proud of them
    pt.add(back.H); behind = pt.like(); undergrowth(behind, i); attendant(behind, i, ATT[i]); behind.add(k['tail'].H - 0.); pt.add(behind.H)
    return pt
def build(ppc=10.24):
    H = np.zeros((int(50 * ppc), int(400 * ppc)), F)
    y = 50 - (np.arange(H.shape[0]) + .5) / ppc
    for i in range(4): p = one(i); p.H = np.where(p.Y < 2.3, -1e6, p.H).astype(F); blit(H, p, 50 + 100 * i)
    return H
