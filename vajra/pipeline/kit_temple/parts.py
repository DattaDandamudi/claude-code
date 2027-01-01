"""Reusable members of the order: stone courses, pilasters, aedicules (kuta, shala, panjara), eaves, buds, chains."""
from tk import *

def course(prof, x0, x1, z, rng, bl=1.0, full=None, c=.010, chips=1, chip=.035, back=False, jit=.004, y=0., lip=None, maxlen=.6):
    """A straight moulding course built from separate dressed stones with arrised ends, front +Z. prof() is a factory, o measured from z.
    full=(s0,total) keeps trim patterns running through; lip=(o,y) is where chips bite."""
    g = Geo(); W = x1 - x0
    if Q.lod: return g.put(sweep(prof(), [(x0, y, z), (x1, y, z)], maxlen=1.6, span=full or (0, W), caps=(True, True)))
    n = max(1, round(W / bl)); ws = 1 + (rng.random(n) - .5) * .45; e = x0 + np.concatenate([[0], np.cumsum(ws / ws.sum())]) * W
    for i in range(n):
        s0 = (e[i] - x0); full_ = full or (0, W); a, b = e[i], e[i + 1]; dz = -jit * rng.random(); st = sweep(prof(), [(a, y, z + dz), (b, y, z + dz)], maxlen=maxlen, ec=c, span=(full_[0] + s0, full_[1]), rng=rng, caps=(True, True))
        for _ in range(chips):
            if lip is None or rng.random() > .55: continue
            sd = 1 if rng.random() < .5 else -1; p = np.array([b if sd > 0 else a, y + lip[1], z + dz + lip[0]]); nn = unit((sd * (.35 + .5 * rng.random()), (rng.random() - .35) * 1.0, .8 + .5 * rng.random())); clip(st, nn, float(nn @ p) - chip * (.4 + rng.random()), prof().mat, at=p, rad=chip * 5, bump=.006, rng=rng)
        g.put(st, uvoff=rng.random(2) * 4)
    return g

def rings(p, h, k, trim=None):
    """k thin turned fillets inside height h."""
    q = h / k
    for i in range(k): p.by(.012, 0).by(0, q * .62).by(-.012, 0).by(0, q * .38)
    return p

def bud(r, h, mat, n=8, tiers=2, stem=.25):
    """Hanging lotus bud, tip down at y=0, stem to y=h."""
    g = Geo(); a = h * (1 - stem); p = Prof(0, 0, mat); p.arc(r * .9, a * .55, .35, 6).arc(r * .55, a, .5, 5) if not fine(0) else p.p.__setitem__(0, (r * .45, a * .97)); st = h * stem
    p.to(r * .40, a + st * .2).to(r * .62, a + st * .3).to(r * .62, a + st * .55).to(r * .4, a + st * .65).to(r * .4, h); g.put(lathe(p, 12, sm=50))
    if fine(0):
        q = Prof(r * .05, 0, mat); q.arc(r * .98, a * .56, .33, 6).arc(r * .50, a * .99, .45, 4)
        def mod(th, y, rr): k = np.abs(np.cos(th * n / 2)); f = np.clip((y - a * .05) / (a * .3), 0, 1); return rr * (.92 + .13 * k ** .6 * f)
        g.put(lathe(q, n * 4, keepn=True, mod=mod, sm=50))
    return g

def pilaster(w, d, h, mat, kind=0, trim=True, base=True):
    """Engaged pier: moulded base, shaft with carved panel, cushion and abacus. Back at z=0, standing on y=0."""
    g = Geo(); a, b, c = h * .10, h * .80, h * .93; e = min(w * .16, d * .8, .06); W = -e
    p = Prof(0, 0, mat)
    if base: p.to(0, a * .45).to(W * .4, a * .55).to(W * .4, a * .75).to(W, a)
    else: p = Prof(W, 0, mat)
    ya, yb = a + (b - a) * .06, a + (b - a) * .92; p.to(W, b)
    if trim and fine(1): hw = w / 2 + W; g.put(vstrip(-hw * .72, hw * .72, ya, yb, d + W + .003, mat, CREEP)); [g.put(box(x - hw * .05, x + hw * .05, ya, yb, d + W - .01, d + W + .010, mat, .003, skip='-z')) for x in (-hw * .79, hw * .79)] if fine(0) else None
    p.to(W - e * .5, b + h * .012).to(W - e * .5, b + h * .03).arc(W - e * .3, b + h * .085, .9, 6).to(W, b + h * .09).to(W, c - h * .015).ogee(0, c, 4, inv=True).to(0, h).to(-w / 2 + .01, h)
    path = u_path(-w / 2, w / 2, 0, d); return g.put(sweep(p, path, cc=.008, bev=.006, uq=.125, maxlen=3))

def pier(w, d, h, mat):
    """Miniature pilaster for aedicules."""
    e = w * .12; p = Prof(0, 0, mat).to(0, h * .12).to(-e, h * .15).to(-e, h * .78).to(e * .2, h * .84).to(-e, h * .89).to(e * .6, h * .95).to(e * .6, h); return sweep(p, u_path(-w / 2, w / 2, 0, d), cc=0, bev=0, maxlen=9, tol=.004)

def eave_prof(mat, o, y, d, h, t=.05, trim=None):
    """Kapota: soffit out to a drip lip, then the double-curved roll back in. Starts at (o,y), projects d, rises h."""
    return Prof(o, y, mat).to(o + d * .82, y - h * .10).to(o + d, y - h * .06).to(o + d, y + t * .7).arc(o + d * .30, y + h * .72, .42, 7, trim=trim).to(o + d * .22, y + h * .78).to(o + d * .22, y + h)

def ribs(curve, w, d, xs, mat, z=0.):
    """Rafters on the underside of an eave following curve [(o,y)...] at each x."""
    g = Geo()
    if not fine(0): return g
    C = np.asarray(curve, float); C = C if Q.lod == 0 else C[[0, -1]]; n = len(C)
    for x in xs:
        V, t = [], []
        for o, y in C: V += [(x - w / 2, y + .005, z + o), (x - w * .36, y - d, z + o), (x + w * .36, y - d, z + o), (x + w / 2, y + .005, z + o)]
        for i in range(n - 1):
            for k in range(3): a, b = i * 4 + k, i * 4 + k + 1; t += [(a, b, b + 4), (a, b + 4, a + 4)]
        e = (n - 1) * 4; t += [(e, e + 1, e + 2), (e, e + 2, e + 3)]; V = np.array(V); t = np.array(t)
        g.add(V, t, boxuv(V, t, (x * 1.3, 0)), mat, .3, 30.)
    return g

def rafter(curve, w, d, mat, under=False):
    """Raised rib over an XY curve (ccw), w wide in Z, d proud: three faces."""
    C = np.asarray(curve, float); t = np.gradient(C, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True); N = np.stack([t[:, 1], -t[:, 0]], 1); O = C + N * d; n = len(C); h = w / 2; V = np.concatenate([np.c_[C, np.full(n, h)], np.c_[O, np.full(n, h * .8)], np.c_[O, np.full(n, -h * .8)], np.c_[C, np.full(n, -h)]]); tr = [q for r in range(4 if under else 3) for i in range(n - 1) for q in ((r * n + i, (r * n + n) % (4 * n) + i + 1, r * n + i + 1), (r * n + i, (r * n + n) % (4 * n) + i, (r * n + n) % (4 * n) + i + 1))]
    tr = np.array(tr)[:, ::-1]; P = V[tr[2 * (n - 1) + (n - 1)]]; nn = np.cross(P[1] - P[0], P[2] - P[0]); nn3 = np.r_[N[n // 2], 0]; tr = tr if nn @ nn3 > 0 else tr[:, ::-1]; return Geo().add(V, tr, boxuv(V, tr), mat, .4, 50.)

def kuta(w, h, mat, mini=False, fin=None):
    """Square domed aedicule standing on y=0; w is the eave width."""
    g = Geo(); a = w / 2; m = 1 if mini else 0; fin = fin or mat
    y = [0, .10 * h, .36 * h, .47 * h, .54 * h, .80 * h]
    p = Prof(a * .86, 0, mat).to(a * .86, y[1] * .5).to(a * .80, y[1] * .7).to(a * .80, y[1]).to(a * .64, y[1]).to(a * .64, y[2], trim=None if mini else NICHE if False else None).to(a * .72, y[2] + .004 * h)
    e = eave_prof(mat, a * .72, y[2] + .01 * h, a * .28, y[3] - y[2] - .01 * h, .03 * h); p.p += e.p[1:]; base = len(p.groups); p.groups += e.groups; p.g += [(q[0] + base, q[1], q[2]) for q in e.g]; p.cv += e.cv
    p.to(a * .56, y[3]).to(a * .56, y[4], trim=None if mini else BEADS).to(a * .66, y[4]).to(a * .70, y[4] + .015 * h).to(a * .70, y[4] + .03 * h); p.ogee(a * .60, y[4] + .06 * h, 2).arc(a * .16, y[5], .62, 9).to(a * .20, y[5] + .01 * h).to(a * .20, y[5] + .025 * h).to(0, y[5] + .025 * h)
    g.put(square(p, a * .6, bev=.006, cc=.006, tol=.006 if mini else None, maxlen=3))
    if fine(1) or not mini:
        k = kudu(a * .62, mat, segs=m); [g.put(k, R('y', i * pi / 2) @ T(0, y[4] + .10 * h, a * .60)) for i in range(4)]
        if fine(0): k = kudu(a * .34, mat, segs=1); [g.put(k, R('y', i * pi / 2) @ T(0, y[2] + .055 * h, a * .90)) for i in range(4)]
    if fine(0) and not mini:
        for i in range(4):
            for s in (-1, 1): g.put(pier(a * .26, a * .10, y[2] - y[1], mat), R('y', i * pi / 2) @ T(s * a * .50, y[1], a * .60))
        for i in range(4): g.put(tilepatch(-a * .34, a * .34, y[1] + .02 * h, y[2] - .01 * h, a * .645, mat, NICHE), R('y', i * pi / 2))
    if not mini or fine(1): g.put(lo(lambda: kalasha(h * .20, fin, segs=16)), T(0, y[5] + .02 * h, 0))
    return g

def shala(L, w, h, mat, mini=False, fin=None, fins=3):
    """Oblong barrel-roofed aedicule along X; L x w eave size."""
    g = Geo(); a, b = w / 2, L / 2; fin = fin or mat; y = [0, .10 * h, .36 * h, .47 * h, .54 * h, .82 * h]
    p = Prof(-a * .14, 0, mat).to(-a * .14, y[1] * .5).to(-a * .2, y[1] * .7).to(-a * .2, y[1]).to(-a * .36, y[1]).to(-a * .36, y[2]).to(-a * .28, y[2] + .004 * h); e = eave_prof(mat, -a * .28, y[2] + .01 * h, a * .28, y[3] - y[2] - .01 * h, .03 * h); p.p += e.p[1:]; n0 = len(p.groups); p.groups += e.groups; p.g += [(q[0] + n0, q[1], q[2]) for q in e.g]; p.cv += e.cv
    p.to(-a * .44, y[3]).to(-a * .44, y[4], trim=None if mini else BEADS).to(-a * .3, y[4]).to(-a * .3, y[4] + .03 * h).to(-a * .9, y[4] + .03 * h); g.put(sweep(p, rect(b, a), closed=True, bev=.006, cc=.006, tol=.006 if mini else None, maxlen=3))
    r = a * .80; y0 = y[4] + .03 * h; H = y[5] - y0; n = sg(14, 5); th = np.linspace(-.18 * pi, 1.18 * pi, n + 1); arc = np.stack([r * np.cos(th) * (1 - .10 * np.clip(np.sin(th), 0, 1) ** 4), y0 + H * (.24 + .76 * np.clip(np.sin(th), -.35, 1))], 1); arc[:, 1] = np.maximum(arc[:, 1], y0); arc[0, 1] = arc[-1, 1] = y0
    Lr = b - a * .22; g.put(extrude(arc, -Lr, Lr, mat, 0., sm=40), R('y', pi / 2))
    if fine(0) and not mini:
        for x in np.linspace(-Lr * .94, Lr * .94, max(4, round(2 * Lr / .24))): g.put(rafter(arc, .036, .016, mat), T(x, 0, 0) @ R('y', pi / 2))
    if fine(1) or not mini:
        k = kudu(r * 1.55, mat, segs=1 if mini else 0, d=a * .16); [g.put(k, R('y', s * pi / 2) @ T(0, y0 + H * .36, Lr)) for s in (1, -1)]
        k = kudu(a * .95, mat, segs=1 if mini else 0, d=a * .22); [g.put(k, R('y', s) @ T(0, y0 + H * .34, r * .90)) for s in (0, pi)]
        if fine(0):
            k = kudu(a * .34, mat, segs=1); m = max(2, round(L / w * 1.6)); [g.put(k, R('y', s) @ T(x, y[2] + .055 * h, a * .88)) for s in (0, pi) for x in np.linspace(-b * .7, b * .7, m)]
    if fine(0) and not mini:
        m = max(3, round(L / w * 1.7)); xs = np.linspace(-b + a * .5, b - a * .5, m)
        for s in (0, pi):
            for x in xs: g.put(pier(a * .24, a * .10, y[2] - y[1], mat), R('y', s) @ T(x, y[1], a * .64 - .01))
            for x0, x1 in zip(xs, xs[1:]): g.put(tilepatch(x0 + a * .14, x1 - a * .14, y[1] + .02 * h, y[2] - .01 * h, a * .645, mat, NICHE if x1 - x0 < a else DIAPER), R('y', s))
    if fine(1): kl = lo(lambda: kalasha(h * .20, fin, segs=16)); [g.put(kl, T(x, y[5] - .01 * h, 0)) for x in (np.linspace(-Lr * .8, Lr * .8, fins) if fins > 1 else [0.])]
    return g

def panjara(w, h, d, mat, mini=False):
    """Narrow aedicule with an apsidal kudu front; back at z=0."""
    g = Geo(); a = w / 2; p = Prof(0, 0, mat).to(0, .1 * h).to(-a * .25, .1 * h).to(-a * .25, .5 * h).to(-a * .1, .51 * h).arc(-a * .5, .62 * h, .5, 3).to(-a * .5, .70 * h).to(-a * .95, .70 * h); g.put(sweep(p, rect(a, d / 2 + .02, 0, d / 2 - .02), closed=True, bev=.005, cc=.005, maxlen=3, tol=.006 if mini else None))
    g.put(kudu(w * .86, mat, d=d * .5, segs=1 if mini else 0), T(0, .68 * h, d * .55)); return g

def niche(w, h, dep, mat, frame=.10, tile=None):
    """Shadowed recess box open to +Z at z=0 (interior faces only) with a stepped frame."""
    g = Geo(); a = w / 2; P = lambda x0, x1, y0, y1, z0, z1: 0
    q = lambda c: g.put(quadpatch(c, mat)); q([(-a, 0, -dep), (a, 0, -dep), (a, h, -dep), (-a, h, -dep)]) if tile is None else g.put(tilepatch(-a, a, 0, h, -dep, mat, tile))
    q([(-a, 0, 0), (-a, 0, -dep), (-a, h, -dep), (-a, h, 0)]); q([(a, 0, -dep), (a, 0, 0), (a, h, 0), (a, h, -dep)]); q([(-a, 0, 0), (a, 0, 0), (a, 0, -dep), (-a, 0, -dep)]); q([(-a, h, -dep), (a, h, -dep), (a, h, 0), (-a, h, 0)])
    return g

def frame(prof, w, h, z=0., sill=False, **k):
    """Mitred frame round an opening w x h standing on y=0: o grows away from the opening, profile height is +Z."""
    a = w / 2; P = [(a, 0, z), (a, h, z), (-a, h, z), (-a, 0, z)]; return sweep(prof, P, up=(0, 0, 1), closed=False, **k)

def chain(p0, p1, link, r, mat):
    """Oval links between two points."""
    p0, p1 = np.asarray(p0, float), np.asarray(p1, float); L = np.linalg.norm(p1 - p0); g = Geo(); d = (p1 - p0) / L
    if Q.lod == 2: return tube([p0, p1], r * 1.6, mat, 3, caps=False)
    n = max(1, round(L / (link * .74))); st = L / n; th = np.arange((10, 6)[Q.lod]) / (10, 6)[Q.lod] * 2 * pi; u = unit(np.cross(d, (0, 0, 1) if abs(d[2]) < .9 else (1, 0, 0))); v = np.cross(d, u)
    for i in range(n):
        c = p0 + d * st * (i + .5); a = u if i % 2 else v; o = [c + d * cos(t) * link / 2 + a * sin(t) * link * .30 for t in th]; g.put(tube(o, r, mat, 5, closed=True, up0=np.cross(d, a)))
    return g

def lampcup(r, mat, y=0.):
    p = Prof(0, y, mat).to(r * .45, y).to(r * .45, y + r * .12).to(r * .22, y + r * .25).to(r * .22, y + r * .4).arc(r, y + r * .85, .3, 4).to(r, y + r * .95).to(r * .85, y + r * .95).arc(0, y + r * .62, -.25, 3); return lathe(p, 12, sm=45)

def rosette(r, d, mat, n=16, seat=0.):
    """Open lotus medallion facing +Z: beaded rim, two rings of petals, domed seed-pod. r radius, d relief. Fills the great horseshoe windows."""
    l = Q.lod; per = (4, 2, 1)[l]; p = Prof(r * 1.03, seat, mat).to(r * 1.0, d * .30).to(r * .97, d * .30).to(r * .93, d * .10); p.arc(r * .64, d * .30, .42, 4).to(r * .60, d * .22); p.arc(r * .27, d * .52, .42, 4).to(r * .23, d * .40).to(r * .22, d * .62); p.arc(0, d * .88, .5, 3)
    def mod(th, y, rr): o_ = rr > r * .62; k = np.where((rr > r * .29) & (rr < r * .92), 1., 0.); a_ = np.abs(np.cos(th * n / 2 + np.where(o_, pi / 2, 0.))); return rr * (1 - .13 * k * (1 - a_ ** .7) * np.where(o_, 1., 1.3))
    q = lathe(p, n * per if l < 2 else 10, keepn=True, mod=mod if l < 2 else None, sm=46, bev=0); return Geo().put(q, R('x', pi / 2))
def great_kudu(w, mat, d, n=16):
    """Large gavaksha with a lotus rosette instead of the plain boss."""
    g = Geo().put(kudu(w, mat, d=d, boss=Q.lod > 1))
    if Q.lod < 2: g.put(rosette(w * .29, d * .8, mat, n), T(0, 0, d * .38))
    return g
