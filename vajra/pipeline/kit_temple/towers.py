"""Gopuram and shikharas. Plans are stepped polygons in XZ (order as tk.rect); spires are lofted plan rings with real bhumi mouldings."""
from tk import *
from parts import *
from pieces_c import kirti, makara
from pieces_b import jali
import sdf
rs = np.random.default_rng

# ---------------------------------------------------------------- gopuram
def gate_wall(g, m, prof, hx, hz, w, y1, **k):
    """Sweep a base profile round a block pierced by a passage of width w along Z: two C-shaped runs that return into the passage."""
    a = w / 2
    for s in (1, -1):
        P = [(-a, -hz), (-a, hz)] if False else None
        a_ = a + .78; path = [(a_, hz), (hx, hz), (hx, -hz), (a_, -hz)] if s > 0 else [(-a_, -hz), (-hx, -hz), (-hx, hz), (-a_, hz)]
        g.put(sweep(prof(), path, **k))

def tala(g, m, hx, hz, y, h, d, mini, op=1.3, out=.8):
    """One storey: string course, wall with paired piers and window aediculae, kapota eave; its hara of kuta, shala and panjara stands on the ledge."""
    wall = .56 * h; e = .20 * h; ix, iz = hx - d, hz - d
    g.put(sweep(Prof(-1.0, y, m).to(d * .55, y).to(d * .55, y + .05 * h).to(d * .40, y + .07 * h).to(.0, y + .10 * h).to(0, y + wall, trim=None).to(.06, y + wall + .02).to(.06, y + wall + .06 * h, trim=BEADS if fine(0) else None).to(.02, y + wall + .07 * h).to(-1., y + wall + .07 * h), rect(ix, iz), closed=True, maxlen=2.4, cc=.025, bev=.02, uq=.25))
    q = eave_prof(m, .04, y + wall + .07 * h, d * .95, e, .07); q.to(-.2, y + wall + .07 * h + e).to(-1.2, y + wall + .07 * h + e); g.put(sweep(q, rect(ix, iz), closed=True, maxlen=2.4, cc=.02, bev=.02, tol=.02))
    top = y + wall + .07 * h + e; ph = wall - .10 * h; pr = lo(lambda: pier(.26 * h / 3.4, .14 * h / 3.4, ph, m), 0) if Q.lod < 2 else None
    for a, L, D in ((0, ix, iz), (pi, ix, iz), (pi / 2, iz, ix), (-pi / 2, iz, ix)):
        n = max(3, int(round(2 * L / (1.05 * h / 3.4 + .25)))); xs = np.linspace(-L + .22, L - .22, n)
        if pr is not None:
            for x in xs:
                if abs(x) > op * .62: g.put(pr, R('y', a) @ T(x, y + .10 * h, D - .01))
        if fine(1): # kudus on the eave
            k = lo(lambda: kudu(.50 * h / 3.4, m, d=.10), 1); [g.put(k, R('y', a) @ T(x, y + wall + .07 * h + e * .45, D + d * .84) @ R('x', -.6)) for x in np.linspace(-L * .86, L * .86, max(2, n // 2 + 1))]
        if a in (0, pi): # projecting middle bay with a dark window, the vertical file of openings every gopuram has
            M = R('y', a); ww, wh, z0, z1 = op * .60, ph * .80, D - .02, D + out; yb = y - .02; hw = op * .5 + .30 * h / 3.4
            B = Geo(); bp = lambda: Prof(-.3, 0, m).to(.10, 0).to(.10, .10 * h).to(.04, .12 * h).to(0, .14 * h).to(0, .15 * h + wh); [B.put(sweep(bp(), u_path(*x, z0, z1), maxlen=9, cc=.02, bev=.015)) for x in ((-hw, -ww / 2), (ww / 2, hw))]; B.put(box(-hw, hw, .15 * h + wh, .13 * h + wh + .16, z0, z1, m, .015)); B.put(box(-ww / 2, ww / 2, 0, .15 * h, z0, z1 + .06, m, .015)); B.put(niche(ww, wh, min(.55, out * .8), m), T(0, .15 * h, z1)); B.put(frame(Prof(.10, -.02, m).to(.10, .07).to(.03, .07, trim=BEADS if fine(0) else None).to(0, .03).to(0, -.02), ww, wh, 0, maxlen=9, cc=0, bev=.008), T(0, .15 * h, z1)); [B.put(lo(lambda: pier(.20 * h / 3.4, .12, wh + .10, m), 0), T(sx * (hw - .13 * h / 3.4), .14 * h, z1 - .01)) for sx in (-1, 1)]
            y2 = .13 * h + wh + .16; e2 = eave_prof(m, -.02, y2, .24, .24 * h / 3.4, .05); e2.to(-.3, y2 + .24 * h / 3.4); B.put(sweep(e2, u_path(-hw, hw, z0, z1), maxlen=9, cc=.012, bev=.012, tol=.012)); B.put(lo(lambda: kudu(hw * 1.18, m, d=.24), 0), T(0, y2 + .24 * h / 3.4 + hw * .40, z1 - .16)); B.put(box(-hw * .8, hw * .8, y2 + .1, y2 + .24 * h / 3.4 + hw * .75, z0, z1 - .15, m, .02)); g.put(B, M @ T(0, yb, 0))
    return top

def hara(g, m, hx, hz, y, h, w, fin, d=1):
    """Row of miniature shrines along the ledge: kutas on the corners, shalas and panjaras between."""
    def mk(f, *a, **k): return lo(lambda: f(*a, **k), d if Q.lod == 0 else 1 if Q.lod == 1 else 0)
    K, SH, P = mk(kuta, w * 1.12, h, m, mini=True, fin=fin), {}, mk(panjara, w * .62, h * .82, w * .30, m, mini=True); cx, cz = hx - w * .5, hz - w * .5
    for sx in (-1, 1):
        for sz in (-1, 1): g.put(K, T(sx * cx, y, sz * cz))
    for a, L, D in ((0, cx, cz), (pi, cx, cz), (pi / 2, cz, cx), (-pi / 2, cz, cx)):
        span = 2 * L - w * 1.25; n = max(1, int(round(span / (w * 2.6)))); n += (n % 2 == 0) if a in (0, pi) else 0; st = span / n; l = min(w * 1.9, st * .70); key = round(l, 3)
        if key not in SH: SH[key] = mk(shala, l, w * 1.02, h * 1.02, m, mini=True, fin=fin, fins=3)
        for i in range(n):
            x = -span / 2 + (i + .5) * st
            if a in (0, pi) and i == n // 2: continue
            g.put(SH[key], R('y', a) @ T(x, y, D))
            if Q.lod < 2 and i < n - 1: g.put(P, R('y', a) @ T(x + st / 2 + (0 if a not in (0, pi) else -.12 if i == n // 2 - 1 else .12 if i == n // 2 else 0), y, D + w * .06))
        if Q.lod < 2: [g.put(P, R('y', a) @ T(s * (span / 2 + .02), y, D + w * .02)) for s in (-1, 1)]

def gopuram():
    """Gate tower 20 x 32 x 12: two granite storeys pierced by a 4 x 6 passage, five brick-and-stucco talas in buff stone, barrel shala roof with seven finials."""
    g = Geo(); m = GRAN; b = BUFF; rng = rs(91); hx, hz, w, ph = 9.52, 5.52, 4.0, 6.0; a = w / 2
    f = lambda: Prof(-.5, 0, m).to(.45, 0).to(.45, .32).to(.38, .36).to(.38, .46).ogee(.12, .86, 8, trim=PETAL).to(.12, .92).to(.18, .94).to(.18, 1.0).arc(.18, 1.42, .75, 9).to(.10, 1.45).to(.10, 1.52).to(-.06, 1.54).to(-.06, 2.04, trim=ELEPH).to(.02, 2.08).to(.02, 2.14).to(.22, 2.19).to(.24, 2.17).to(.24, 2.25).arc(.03, 2.52, .42, 7).to(.02, 2.56).to(.10, 2.58).to(.10, 2.86, trim=GEESE).to(-.0, 2.90).to(-.5, 2.90)
    def ff(): p = f(); p.p = [(o - .45 * 0, y) for o, y in p.p]; return p
    gate_wall(g, m, ff, hx, hz, w, 2.9, maxlen=1.5, cc=.03, bev=.02, uq=.25, joints=[1.7 + 1.55 * i for i in range(24)] if fine(0) else None, jd=.02, jg=.012, seat=.012)
    # storey wall
    y0, y1 = 2.9, 7.35
    for s in (1, -1):
        if fine(0):
            for M, x0, x1, D in ((R('y', 0), a if s > 0 else -hx, hx if s > 0 else -a, hz), (R('y', pi), a if s > 0 else -hx, hx if s > 0 else -a, hz)): g.put(ashlar(x0, x1, y0, y1, D, .12, m, rng, .62, 1.25, .012, .010), M)
            g.put(ashlar(-hz, hz, y0, y1, hx, .12, m, rng, .62, 1.25, .012, .010), R('y', s * pi / 2))
        else:
            for M, x0, x1, D in ((R('y', 0), a if s > 0 else -hx, hx if s > 0 else -a, hz), (R('y', pi), a if s > 0 else -hx, hx if s > 0 else -a, hz)): g.put(ashlar(x0, x1, y0, y1, D, .12, m, rng), M)
            g.put(ashlar(-hz, hz, y0, y1, hx, .12, m, rng), R('y', s * pi / 2))
        g.put(box(min(s * (a + .05), s * (hx - .1)), max(s * (a + .05), s * (hx - .1)), 0, 8.4, -hz + .1, hz - .1, m, 0))
    P = pilaster(.52, .22, y1 - y0, m); P2 = pilaster(.40, .20, y1 - y0, m, trim=False)
    for M in (R('y', 0), R('y', pi)):
        for x in (2.75, 4.25, 6.05, 7.55, 9.05): [g.put(P if x in (4.25, 6.05, 9.05) else P2, M @ T(s * x, y0, hz - .01)) for s in (-1, 1)]
        for s in (-1, 1): # deep shrine niches between the piers with eave and pavilion crown
            N_ = Geo(); W, H = .95, 2.15; N_.put(tilepatch(-W / 2, W / 2, 0, H, .03, m, NICHE)); N_.put(frame(Prof(.17, -.02, m).to(.17, .14).to(.12, .17).to(.04, .17, trim=ROPE).to(.0, .12).to(.0, .0), W, H, 0, maxlen=9, bev=.01, cc=0)); N_.put(sweep(eave_prof(m, -.02, H + .16, .20, .24, .05).to(-.2, H + .40), u_path(-W / 2 - .22, W / 2 + .22, 0, .20), maxlen=9, bev=.01)); N_.put(shala(1.15, .5, .95, m, mini=True), T(0, H + .38, .02)); N_.put(box(-W / 2 - .25, W / 2 + .25, -.22, 0, 0, .30, m, .02)); g.put(N_, M @ T(s * 5.15, y0 + .55, hz)); 
    for s in (-1, 1):
        for z in (-4.9, -2.5, 0, 2.5, 4.9): g.put(P if abs(z) > 1 else P, R('y', s * pi / 2) @ T(z, y0, hx - .01))
        for z in (-3.7, -1.25, 1.25, 3.7): g.put(panjara(.85, 2.6, .20, m), R('y', s * pi / 2) @ T(z, y0 + .5, hx - .01))
    # passage: jambs, inner piers, beams and slab ceiling at 6 m
    for s in (-1, 1):
        q = [(s * a, 0, -hz), (s * a, 0, hz), (s * a, 6.2, hz), (s * a, 6.2, -hz)]; q = q if s > 0 else [q[1], q[0], q[3], q[2]]
        if fine(0): g.put(ashlar(-hz + .92, hz - .92, 0, ph, -a, .1, m, rng, .60, 1.2, .012, .010), R('y', s * -pi / 2)); g.put(backing(-hz + .9, hz - .9, 0, ph, -a - .04, m), R('y', s * -pi / 2))
        else: g.put(quadpatch(q, m, nu=4, nv=3))
        for z in (-hz + .02, hz - .02): pass
        pp = pilaster(.55, .16, ph - .55, m); [g.put(pp, R('y', -s * pi / 2) @ T(z, 0, -a - .0) @ T(0, 0, 0)) for z in (-3.6, -1.2, 1.2, 3.6)]
        for M in (0, pi): # carved jamb bands at both mouths
            J = Geo(); pr = Prof(0, -.92, SCH).to(0, .10).to(.18, .10, trim=CREEP).to(.18, .18).to(.28, .18, trim=BEADS).to(.28, .12).to(.58, .12, trim=PETAL).to(.58, .20).to(.72, .20, trim=ROPE).to(.72, -.1); 
    for M in (0, pi):
        pr = Prof(.80, -.1, SCH).to(.80, .30).to(.68, .30, trim=ROPE).to(.66, .22).to(.36, .22, trim=PETAL).to(.34, .30).to(.24, .30, trim=BEADS).to(.22, .20).to(.0, .20, trim=CREEP).to(.0, -.95); g.put(sweep(pr, [(a, 0, hz + .05), (a, ph, hz + .05), (-a, ph, hz + .05), (-a, 0, hz + .05)], up=(0, 0, 1), maxlen=1.6, cc=0, bev=.012, uq=.25), R('y', M)); g.put(box(-a, a, ph, 8.4, hz - .8, hz, m, 0), R('y', M)); g.put(kudu(.75, SCH, d=.18), R('y', M) @ T(0, ph + .36, hz + .30)); g.put(kirti(1.25, (2700, 900, 160), SCH), R('y', M) @ T(0, ph + 1.40, hz + .10)) if True else None
    g.put(quadpatch([(-a, ph, -hz), (a, ph, -hz), (a, ph, hz), (-a, ph, hz)], m, nu=2, nv=4)); [g.put(box(-a, a, ph - .55, ph + .02, z - .30, z + .30, m, .02, trim={'+z': CREEP, '-z': CREEP})) for z in (-3.6, -1.2, 1.2, 3.6)]
    if fine(1): [g.put(tilepatch(-.85, .85, -.85, .85, 0, m, LOTUS), T(0, ph - .02, z) @ R('x', pi / 2)) for z in (-2.4, 0, 2.4)]
    # great kapota over the stone storey, with a ribbed soffit
    g.put(sweep(Prof(-1., y1, m).to(.05, y1).to(.05, y1 + .08).to(.12, y1 + .10).to(.12, y1 + .30, trim=BEADS).to(.05, y1 + .32).to(-1., y1 + .32), rect(hx, hz), closed=True, maxlen=2.4, cc=.03, bev=.02))
    e = eave_prof(m, .05, y1 + .32, .40, .72, .11); e.to(-.05, y1 + 1.04).to(-.05, y1 + 1.12).to(.06, y1 + 1.14).to(.06, y1 + 1.34, trim=SPETAL).to(-1.2, y1 + 1.34); g.put(sweep(e, rect(hx, hz), closed=True, maxlen=1.6, cc=.03, bev=.025, joints=[1.4 + 2.05 * i for i in range(29)] if fine(0) else None, jd=.02, jg=.012))
    if fine(0):
        for A, L, D in ((0, hx, hz), (pi, hx, hz), (pi / 2, hz, hx), (-pi / 2, hz, hx)): g.put(ribs([(.06, y1 + .32), (.40, y1 + .25)], .10, .07, np.arange(-L + .2, L, .42), m, D), R('y', A))
    if fine(1):
        k = lo(lambda: kudu(.72, m, d=.16), 0 if Q.lod else 0)
        for A, L, D, n in ((0, hx, hz, 7), (pi, hx, hz, 7), (pi / 2, hz, hx, 4), (-pi / 2, hz, hx, 4)): [g.put(k, R('y', A) @ T(x, y1 + .68, D + .28) @ R('x', -.6)) for x in np.linspace(-L * .84, L * .84, n)]
    # talas
    y = y1 + 1.34; X, Z = hx - .1, hz - .1; hs = [3.75, 3.30, 2.90, 2.55, 2.25]; tot = 25.35 - y; k = tot / sum(hs); sx, sz = 1.05, .70
    for i, h in enumerate(hs):
        h *= k; dd = .62 - .05 * i; ww = 1.30 - .11 * i; hr = h * .47; hara(g, b, X, Z, y, hr, ww, b, 1 if i < 3 else 2); y = tala(g, b, X - ww * .80, Z - ww * .62, y, h, .42 - .03 * i, True, 1.9 - .16 * i, ww * .62 + .12); X -= sx; Z -= sz; g.put(box(-X, X, y - .16, y + .015, -Z, Z, b, .02))
    # neck, barrel roof
    X0, Z0 = X + .15, Z - .02; g.put(sweep(Prof(-1.5, y, b).to(-.55, y).to(-.55, y + .10).to(-.62, y + .12).to(-.62, y + .85, trim=DIAPER if False else GEESE).to(-.52, y + .88).to(-.30, y + .95).to(-.30, y + 1.08, trim=BEADS).to(-.55, y + 1.12).to(-2., y + 1.12), rect(X0, Z0), closed=True, maxlen=3, cc=.02, bev=.02)); y += 1.06
    L, r, H = X0 - .30, Z0 - .28, 4.05; n = sg(26, 8); th = np.linspace(-.20 * pi, 1.20 * pi, n + 1); arc = np.stack([r * 1.10 * np.cos(th) * (1 - .20 * np.clip(np.sin(th), 0, 1) ** 3), y + H * np.clip(.26 + .74 * np.sin(th), 0, 1)], 1); arc[0, 1] = arc[-1, 1] = y; V = Geo().put(extrude(arc, -L, L, b, 0., sm=42)); g.put(V, R('y', pi / 2))
    if fine(1):
        m_ = 13 if fine(0) else 7
        for x in np.linspace(-L * .98, L * .98, m_): g.put(rafter(arc, .14, .06, b), T(x, 0, 0) @ R('y', pi / 2))
        if fine(0): # rows of small kudus on the vault, like scales
            K_ = lo(lambda: kudu(.62, b, d=.12), 1)
            for j, (t, off) in enumerate(((.30, 0), (.42, .5), (.53, 0))): 
                c = np.array([np.interp(t * pi / 2 / 1.0, th, arc[:, 0]), np.interp(t * pi / 2, th, arc[:, 1])]); c2 = np.array([np.interp(t * pi / 2 + .05, th, arc[:, 0]), np.interp(t * pi / 2 + .05, th, arc[:, 1])]); tl = atan2(c[0] - c2[0], c2[1] - c[1])
                for s in (0, pi): [g.put(K_, R('y', s) @ T(x, c[1], c[0] - .02) @ R('x', -tl)) for x in (np.arange(-5, 6) + off) * L / 6.2 if abs(x) < L * .95 and abs(x) > 1.35]
    big = great_kudu(r * 1.62, b, .42); [g.put(big, R('y', s * pi / 2) @ T(0, y + H * .40, L - .02)) for s in (-1, 1)]
    [g.put(great_kudu(1.75, b, .40, 12), R('y', s) @ T(0, y + H * .36, r * 1.0)) for s in (0, pi)]
    g.put(sweep(Prof(-.12, 0, b).to(.0, 0).to(.05, .05).to(.05, .16, trim=BEADS if fine(0) else None).to(-.02, .20).to(-.3, .20), rect(L + .02, .20), closed=True, maxlen=9, bev=.01), T(0, y + H - .04, 0)); K = lo(lambda: kalasha(1.80, BRASS, segs=18), 0); yk = y + H + .13; k2 = (32 - yk) / 1.80; [g.put(K, T(x, yk, 0) @ S(k2 * .50, k2, k2 * .50)) for x in np.linspace(-L * .90, L * .90, 7)]
    return g
def gopuram_empties(): return {'lamp.01': (-2.45, 3.1, 5.95), 'lamp.02': (2.45, 3.1, 5.95), 'lamp.03': (-2.45, 3.1, -5.95), 'lamp.04': (2.45, 3.1, -5.95), 'lamp.05': (0, 5.2, 0), 'socket.01': (0, 5.42, 1.2), 'socket.02': (0, 5.42, -1.2)}  # sockets: bell or lamp hooks under the passage beams

# ---------------------------------------------------------------- nagara spires
def ratha(kind):
    """Unit plan of one side, left to right, as (x, z): karna, pratiratha, bhadra with shadow channels between; returns the full ring in rect() order."""
    if kind == 5: h = [(-.86, .86), (-.60, .86), (-.60, .80), (-.555, .80), (-.555, .94), (-.315, .94), (-.315, .87), (-.27, .87), (-.27, 1.0)]
    elif kind == 4: h = [(-.86, .86), (-.58, .86), (-.58, .94), (-.29, .94), (-.29, 1.0)]
    elif kind == 3: h = [(-.88, .88), (-.45, .88), (-.45, .82), (-.38, .82), (-.38, 1.0)]
    else: h = [(-.88, .88), (-.42, .88), (-.42, 1.0)]
    side = h + [(-x, z) for x, z in h[::-1]][:-1]; out = []
    for k in range(4): c, s = [(1, 0), (0, -1), (-1, 0), (0, 1)][k]; out += [(c * x - s * z, s * x + c * z) for x, z in side]
    return np.array(out, float)
def curve(t, top=.40): return 1 - (1 - top) * (.34 * t + .66 * t ** 2.7)
def mitres(P):
    d = np.roll(P, -1, 0) - P; d /= np.linalg.norm(d, axis=1, keepdims=True); n = np.stack([-d[:, 1], d[:, 0]], 1); n = np.where(((n * 1) @ np.eye(2))[:, :1] == n[:, :1], n, n); a = np.roll(n, 1, 0); return (a + n) / np.maximum(.3, 1 + (a * n).sum(1))[:, None]

def gav(w, mat, d, n=9):
    """Cheapest true gavaksha: a horseshoe roll with a pointed crest round a sunk roundel. 3n triangles, facing +Z, centred on the roundel."""
    th = pi / 2 + np.arange(n) / n * 2 * pi; r = w / 2; c, s = np.cos(th), np.sin(th); low = s < -.55; o = np.c_[r * c * np.where(low, 1.22, 1.), np.where(low, -.86 * r, r * s * 1.02), np.full(n, -d * .25)]; o[0, 1] = r * 1.32
    i_ = np.c_[r * .60 * c, r * .60 * s, np.full(n, d * .60)]; i_[0, 1] *= 1.12; V = np.concatenate([o, i_, [[0, 0, -d * .12]]]); a = np.arange(n); q = (a + 1) % n
    t = np.concatenate([np.stack([a, q, q + n], 1), np.stack([a, q + n, a + n], 1), np.stack([a + n, q + n, np.full(n, 2 * n)], 1)]); g = Geo(); g.add(V, t, boxuv(V, t), mat, .4, 44.); return g

def drop(g, mask):
    """Remove triangles flagged by mask from g."""
    f = g.flat(); q = {k: (f[k][~mask] if k != 'v' else f['v']) for k in Geo.F}; o = Geo(); o.c = [q]; o.nv, o.np = len(f['v']), g.np; return o

def buried(P, solids):
    """True for points well inside any already placed spire: solids = [(matrix, W, H, top)]."""
    r = np.zeros(len(P), bool)
    for M, W, H, top in solids:
        L = (np.c_[P, np.ones(len(P))] @ np.linalg.inv(M).T)[:, :3]; y = L[:, 1] / H; s = W * curve(np.clip(y, 0, 1), top); u, v = np.abs(L[:, 0]) / s, np.abs(L[:, 2]) / s; ok = (y > -.05) & (y < .995)
        r |= ok & ((np.maximum(u, v) < .80) | ((u < .26) & (v < .98)) | ((v < .26) & (u < .98)) | ((u < .54) & (v < .86)) | ((v < .54) & (u < .86)))
    return r
def put_spires(g, items, void=None):
    """Place [(spire, matrix, W, H, top)] in order; whatever sits inside another spire of the cluster is never emitted."""
    S_ = [(M, W, H, top) for _, M, W, H, top in items]
    for i, (s, M, *_x) in enumerate(items):
        q = Geo().put(s, M); f = q.flat(); m = np.zeros(len(f['t']), bool)
        for j, o in enumerate(S_):
            if j != i: ins = buried(f['v'], [o]); m |= ins[f['t']].all(1)
        if void is not None: m |= void(f['v'])[f['t']].any(1)
        g.put(drop(q, m))

def spire(W, H, mat, layers=20, plan=5, kud=3, top=.40, crown=True, fin=None, every=5, rib=24, tier=0, cf=1.):
    """Latina spire, half-width W, height H to the shoulder. Every layer is a drip-lipped eave course; karnas carry bhumi-amalakas, latas an interlocking mesh of gavakshas. tier 0 great spire, 1 urushringa, 2 karnashringa."""
    g = Geo(); l = Q.lod; plan = plan if l == 0 else {5: 4, 4: 2, 3: 2}.get(plan, 2) if l == 1 else 2; N = layers if l == 0 else max(4, round(layers * (.55 if tier else .6))) if l == 1 else max(3, round(layers * (.68, .35, .30)[tier])); P = ratha(plan); m = mitres(P); m = m if ((P + m * .01) ** 2).sum() > (P ** 2).sum() else -m; rows = []; lim = {5: .045, 3: .07}.get(plan, 9.) * .42; tan_ = (np.abs(P).min(1) < .85)[:, None] & (np.abs(P) < np.abs(P).max(1, keepdims=True) - 1e-9) # courses may not close the narrow shadow channels
    q = np.linspace(1.16, .84, N); q = q / q.sum() * H; ys = np.concatenate([[0], np.cumsum(q)]); d = H / min(layers, N * 1.5) * .30 # courses thin towards the top, as in stone
    for i in range(N):
        y0, h, e = ys[i], q[i], d * (1 - .25 * i / N)
        if l == 0 and tier == 0: rows += [(y0, 0., 0), (y0 + h * .30, 0., 0), (y0 + h * .26, e, 0), (y0 + h * .46, e, 1), (y0 + h * .94, d * .25, 0)]
        elif l == 0: rows += [(y0 + h * .22, 0., 0), (y0 + h * .24, e, 0), (y0 + h * .46, e, 1)]
        elif tier < 2: rows += [(y0 + h * .1, 0., 0), (y0 + h * .3, d, 0)]
        else: rows += [(y0, d * .5, 0)]
    rows = ([] if l == 0 and tier == 0 else [(0., 0., 0)]) + rows + [(H, 0., 0)]; K = len(P); off = lambda y, o: np.where(tan_, np.clip(m * o, -lim * W * curve(y / H, top), lim * W * curve(y / H, top)), m * o); X = np.array([np.insert(P * W * curve(y / H, top) + off(y, o), 1, y, 1) for y, o, _ in rows]); V = X.reshape(-1, 3); j, i = np.meshgrid(np.arange(len(rows) - 1), np.arange(K), indexing='ij'); j, i = j.ravel(), i.ravel(); a, b = j * K + i, j * K + (i + 1) % K; t = np.concatenate([np.stack([a, b, b + K], 1), np.stack([a, b + K, a + K], 1)]); wr = np.array([r[2] for r in rows])[j] * .6; g.add(V, t, boxuv(V, t), mat, np.concatenate([wr, wr]), 38.)
    tc = P * W * top; e = earclip(np.c_[tc[:, 0], -tc[:, 1]]); VV = np.c_[tc[:, 0], np.full(K, H), tc[:, 1]]; g.add(VV, e, boxuv(VV, e), mat)
    slope = lambda y: atan2(W * (curve(max(0, y - .2) / H, top) - curve(min(H, y + .2) / H, top)), min(H, y + .2) - max(0, y - .2))
    if l == 0 or (l == 1 and tier < 2): # gavaksha mesh: rows of n and n-1 interlock on the lata, single file on the pratiratha
        nn = ((12, 9), (10, 8), (9, 8))[tier] if l == 0 else (7, 6)
        for i in range(N):
            y = ys[i] + q[i] * .60; w = W * curve(y / H, top); lw = w * (.54 if plan == 5 else .56 if plan == 4 else .80); kd = kud if l == 0 else max(1, kud - 1); s = min(q[i] * .98, lw / kd * .98); n = kd - (i % 2 if kd > 1 else 0); k = gav(s, mat, s * .24, nn[0]); tl = R('x', -slope(y)); o = d * .85
            for a in range(4):
                R0 = R('y', a * pi / 2); [g.put(k, R0 @ T(x, y, w + o) @ tl) for x in (np.arange(n) - (n - 1) / 2) * lw / kd]
                if tier == 0 and plan in (4, 5) and l == 0: k2 = gav(min(s, w * .24), mat, s * .22, nn[1]); [g.put(k2, R0 @ T(sx * w * .435, y, w * .94 + o) @ tl) for sx in (-1, 1)]
    if l < 2 and every and tier < 2: # corner amalakas marking the bhumis
        ev = every if l == 0 else max(2, round(every * .6))
        for i in range(ev - 1, N - 1, ev):
            y = ys[i] + q[i] * .02; w = W * curve(y / H, top); am = _am(w * .165 + d * .5, q[i] * .92, mat, 10 if l == 0 else 6, 3 if l == 0 else 2, y); [g.put(am, T(sx * w * .72, 0, sz * w * .72)) for sx in (-1, 1) for sz in (-1, 1)]
    if crown and l == 2 and tier: # far off a small crown is one turned silhouette
        rt = W * top; h2 = .40 * W * cf; yk = H + .20 * W + h2; f_ = .62 * W * cf; g.put(lathe(Prof(rt * .74, H - .02 * W, mat).to(rt * .74, H + .22 * W).to(rt * 1.40, H + .20 * W + h2 * .45).to(rt * .80, yk).to(rt * .30, yk + .2 * W).to(rt * .52, yk + .2 * W + f_ * .35).to(.01, yk + .2 * W + f_), 6, sm=40, bev=0)); g.top = yk + .2 * W + f_
    elif crown:
        rt = W * top; sg_ = (24, 14, 10)[tier]; ya, ha = H + .20 * W, .40 * W * cf; y2 = ya + ha; yk = y2 + .25 * W
        c = Geo(); p = Prof(0, H - .02 * W, mat).to(rt * 1.02, H).to(rt * 1.02, H + .05 * W).to(rt * .74, H + .07 * W).to(rt * .72, H + .22 * W); c.put(lathe(p, sg_, sm=40, bev=0)); c.put(amalaka(rt * 1.42, ha, mat, ribs=rib, y=ya) if tier == 0 else _am(rt * 1.42, ha, mat, (14, 12)[tier - 1], (5, 3)[tier - 1] if l == 0 else 2, ya) if l < 2 else _am(rt * 1.42, ha, mat, 4, 2, ya))
        if l < 2: p = Prof(rt * .85, y2 - .06 * ha, mat).to(rt * .86, y2 + .04 * W).arc(rt * .42, y2 + .13 * W, .3, 3).to(rt * .36, y2 + .17 * W); c.put(lathe(p, sg_, sm=45, bev=0)); c.put(_am(rt * .62, .11 * W, mat, 12 if tier == 0 else 6, 4 if tier == 0 else 2, y2 + .15 * W))
        if l == 2: c.put(lathe(Prof(rt * .80, y2 - .10 * ha, mat).to(rt * .62, y2 + .14 * W).to(rt * .30, y2 + .27 * W), 10, sm=45, bev=0))
        c.put(lo(lambda: kalasha(.62 * W * cf, fin or mat, segs=(24, 14, 9)[tier]), 0 if tier == 0 else 1 if l < 2 else 0), T(0, yk, 0)); g.put(c); g.top = yk + .62 * W * cf
    return g

def _am(r, h, mat, ribs, rows, y=0.):
    """Amalaka from a zigzag lathe: two columns a rib, so the ribs are real edges at a tenth of the cost."""
    n = ribs * 2; a = np.arange(n) / n * 2 * pi; Y = np.linspace(0, 1, rows + 1); V = [np.array([[0, y, 0]])]
    for u in Y: e = sqrt(max(0, 1 - (2 * u - 1) ** 2)); rr = r * (.58 + .42 * e); k = np.where(np.arange(n) % 2, 1 - .16 * (.35 + .65 * e), 1.); V.append(np.c_[np.sin(a) * rr * k, np.full(n, y + u * h), np.cos(a) * rr * k])
    V.append(np.array([[0, y + h, 0]])); V = np.concatenate(V); i = np.arange(n); q = (i + 1) % n; t = [np.stack([np.zeros(n, int), q + 1, i + 1], 1)]
    for j in range(rows): A, B = 1 + j * n + i, 1 + j * n + q; t += [np.stack([A, B, B + n], 1), np.stack([A, B + n, A + n], 1)]
    e = len(V) - 1; t.append(np.stack([np.full(n, e), 1 + rows * n + i, 1 + rows * n + q], 1)); t = np.concatenate(t); g = Geo(); g.add(V, t, boxuv(V, t), mat, .45, 30.); return g

BASE = [(3.0, 8.5), (3.9, 8.5), (3.9, 8.0), (5.9, 8.0), (5.9, 7.4), (7.4, 7.4), (7.4, 5.9), (8.0, 5.9), (8.0, 3.9), (8.5, 3.9)]  # right front quarter, door jamb to side bay
def base_paths(win=None):
    """Right-hand run front jamb -> back jamb; win = half width of the side window splits it. Returns every run in outside-on-the-right order."""
    q = BASE; full = q + [(x, -z) for x, z in q[::-1]]; L = [(-x, -z) for x, z in full]
    if win is None: return [np.array(full), np.array(L)]
    a = q + [(8.5, win)]; b = [(8.5, -win)] + [(x, -z) for x, z in q[::-1]]; return [np.array(p, float) for p in (a, b, [(-x, -z) for x, z in a], [(-x, -z) for x, z in b])]
def base_ring():
    q = [(-x, z) for x, z in BASE[1:][::-1]] + BASE[1:]; f = [(x, z) for x, z in q if True]; r = [(x, -z) for x, z in f[::-1]]
    P = f + r; out = []
    for p in P: (p not in out) and out.append(p)
    return np.array(out, float)

Y0 = 9.62
def main_cluster():
    """Every spire of the great tower: (half-width, height, [matrices], spire options)."""
    y0 = Y0; A4 = [R('y', a * pi / 2) for a in range(4)]; C = [(5.35, 27.4, [T(0, y0 + 1.0, 0)], dict(layers=25, plan=5, kud=4, every=5, rib=32))]
    for i, (w, h, z, n, pl, kd, dy) in enumerate([(3.75, 19.3, 2.85, 21, 4, 3, .25), (2.85, 13.3, 4.95, 16, 4, 2, .1), (2.05, 8.1, 6.45, 12, 4, 2, 0.)]): C.append((w, h, [A @ T(0, y0 + dy, z) for a, A in enumerate(A4) if not (i == 2 and a == 0)], dict(layers=n, plan=pl, kud=kd, every=6 if i < 2 else 0, tier=1)))
    for w, h, c, dy, n in ((1.62, 6.6, 5.8, 0., 10), (1.72, 9.2, 4.75, 1.4, 12), (1.62, 10.6, 3.75, 5.0, 13)): C.append((w, h, [T(sx * c, y0 + dy, sz * c) for sx in (-1, 1) for sz in (-1, 1)], dict(layers=n, plan=3 if n == 10 else 2, kud=1, every=0, tier=2)))
    for w, h, x, z, dy, n in ((1.12, 4.9, 3.55, 6.75, 0., 8), (1.15, 6.6, 3.1, 5.35, 1.2, 9)): C.append((w, h, [A @ T(sx * x, y0 + dy, z) for A in A4 for sx in (-1, 1)], dict(layers=n, plan=2, kud=1, every=0, tier=2)))
    return C
def small_cluster():
    ys = 3.65; A = lambda q: R('y', q * pi / 2)
    return [(1.92, 5.95, [T(0, ys, 0)], dict(layers=18, plan=5, kud=3, every=4, rib=20)), (1.12, 3.1, [A(q) @ T(0, ys, 1.16) for q in range(4)], dict(layers=10, plan=4, kud=2, every=0, tier=1)), (.56, 1.75, [T(sx * 1.38, ys, sz * 1.38) for sx in (-1, 1) for sz in (-1, 1)], dict(layers=7, plan=2, kud=1, every=0, tier=2))]

def spandrel(L, r, y, mat, up=False):
    """Quarter of a square slab, half-width L, with a round hole of radius r."""
    N = sg(20, 6); a = np.linspace(0, pi / 2, N + 1); c = np.stack([r * np.sin(a), 0 * a + y, r * np.cos(a)], 1); k = L / np.maximum(np.sin(a), np.cos(a)); V = np.concatenate([c, np.stack([k * np.sin(a), 0 * a + y, k * np.cos(a)], 1)]); n = N + 1; t = np.array([(i, i + n, i + n + 1) for i in range(N)] + [(i, i + n + 1, i + 1) for i in range(N)]); P = V[t]; ny = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])[:, 1]; t = np.where(((ny > 0) != up)[:, None], t[:, ::-1], t); return Geo().add(V, t, boxuv(V, t), mat)

def shikhara_main():
    """Shekhari temple tower 18 x 44 x 18. The base is a real chamber: 13.4 m square inside, 6 x 7 m openings front and back (door_grand drops in at z=+-7.65), pierced windows left and right, corbelled ceiling to 15 m."""
    g = Geo(); m = GRAN; b = BUFF; k = SCH; rng = rs(101); J = [1.15 + 1.32 * i for i in range(40)] if fine(0) else None; sw = dict(maxlen=2.4, cc=.03, bev=.02, uq=.25, joints=J, jd=.018, jg=.012, seat=.012, rng=rng); I = 6.7
    pitha = Prof(-.6, 0, m).to(.5, 0).to(.5, .36).to(.43, .40).to(.43, .48).ogee(.24, .90, 8, trim=PETAL).to(.24, .96).to(.36, 1.03).to(.36, 1.07).to(.24, 1.14).to(.18, 1.16).to(.18, 1.58, trim=KIRTI).to(.27, 1.61).to(.27, 1.70).to(.12, 1.73).to(.12, 2.17, trim=ELEPH).to(.20, 2.21).to(.20, 2.30).to(.10, 2.33).to(.10, 2.52).arc(.0, 2.68, .4, 5).to(-.05, 2.70).to(-.6, 2.70)
    jan = lambda y0, y1: Prof(-.05, y0, m).to(-.05, y1)
    for p in base_paths(): g.put(sweep(pitha, p, caps=(True, True), **sw)); g.put(sweep(Prof(-.05, 5.7, m).to(-.05, 6.35).to(.03, 6.38).to(.03, 6.70, trim=CREEP).to(-.02, 6.73).to(-.02, 7.0), p, **{**sw, 'maxlen': 2.6}))
    for p in base_paths(1.3): g.put(sweep(Prof(-.05, 2.70, m).to(-.05, 4.22).to(.03, 4.25).to(.08, 4.32).to(.08, 4.56, trim=BEADS if False else DIAM).to(.03, 4.62).to(-.05, 4.65).to(-.05, 5.70), p, **{**sw, 'maxlen': 2.4}))
    ring = base_ring(); var = Prof(-.3, 7.0, m).to(.06, 7.0).to(.06, 7.42, trim=GEESE).to(.12, 7.46).to(.12, 7.54).to(.02, 7.58); e = eave_prof(m, .02, 7.66, .40, .55, .09); n0 = len(var.groups); 
    g.put(sweep(var.to(-.4, 7.58), ring, closed=True, **sw)); e.to(-.02, 8.21).to(-.02, 8.45, trim=SPETAL).to(-.08, 8.5); g.put(sweep(e, ring, closed=True, **sw)); e2 = eave_prof(b, -.10, 8.50, .42, .55, .09); e2.to(-.14, 9.05).to(-.14, 9.40, trim=DIAPER if False else CREEP).to(-.05, 9.44).to(-.05, 9.62).to(-.6, 9.70); g.put(sweep(Prof(-.4, 7.56, m).to(.04, 7.56).to(.04, 7.67).to(-.4, 7.67), ring, closed=True, maxlen=9, cc=0)); g.put(sweep(e2, ring, closed=True, **sw))
    for q in range(4): # ledge the spires stand on, open over the vault; then the plinth of the great spire
        for x0, x1, z0, z1 in ((-7.2, 7.2, 5.7, 7.2), (-5.75, 5.75, 7.2, 7.85)): g.put(quadpatch([(x0, 9.66, z1), (x1, 9.66, z1), (x1, 9.66, z0), (x0, 9.66, z0)], b, nu=4), R('y', q * pi / 2))
    g.put(sweep(Prof(-.2, 9.62, b).to(.10, 9.62).to(.10, 9.95).to(.02, 10.0).to(.02, 10.45, trim=CREEP if False else None).to(.12, 10.5).to(.12, 10.66).to(-.1, 10.66), rect(5.6, 5.6), closed=True, maxlen=9, cc=.02, bev=.015)); [g.put(spandrel(5.6, 5.05, 10.655, b, True), R('y', q * pi / 2)) for q in range(4)]
    # faces of the wall: (centre along the side, plane, width)
    FA = [(6.65, 7.4, 1.5), (4.9, 8.0, 2.0)]
    def reg(w, H, y): # one register: niche with pillarets and a pavilion top
        N_ = Geo(); a = w * .25; N_.put(tilepatch(-a, a, .10, H * .64, .012, m, NICHE)); pr = pier(w * .13, .11, H * .66, m) if Q.lod < 2 else Geo(); [N_.put(pr, T(s * (a + w * .075), .02, 0)) for s in (-1, 1)]; N_.put(box(-a - w * .16, a + w * .16, -.07, .06, -.02, .16, m, .012)); e_ = eave_prof(m, 0, H * .67, .15, .16, .035); e_.to(-.1, H * .67 + .16); N_.put(sweep(e_, u_path(-a - w * .12, a + w * .12, -.02, .08), maxlen=9, bev=.008, cc=.008, tol=.012)); N_.put(lo(lambda: kudu(w * .40, m, d=.12), 1), T(0, H * .67 + .16 + w * .14, .02)) if Q.lod < 2 else None; return N_
    for y, H in ((2.78, 1.42), (4.70, 1.56)):
        for c, D, w in FA:
            r = reg(w, H, y); [g.put(r, R('y', a * pi / 2) @ T(s * c, y, D - .05)) for a in range(4) for s in (-1, 1)]
    if fine(1):
        C2 = {h: lo(lambda: pilaster(.26, .10, h, m, trim=False), 1) for h in (1.45, 1.68)}
        for y, h in ((2.72, 1.45), (4.66, 1.68)):
            for c, D, w in FA + [(3.45, 8.5, .9)]:
                for a in range(4):
                    for s in (-1, 1):
                        for q in ((-1, 1) if w > 1 else (0,)): g.put(C2[h], R('y', a * pi / 2) @ T(s * c + q * (w / 2 - .17), y, D - .055))
    # side windows
    for s in (-1, 1):
        M = R('y', s * pi / 2); g.put(jali(2.62, 3.02, 8, 9, .14, k), M @ T(0, 2.69, 7.9)); g.put(frame(Prof(.34, -.05, k).to(.34, .12).to(.28, .16).to(.10, .16, trim=CREEP).to(.08, .08).to(0, .06).to(0, -1.79).to(.15, -1.79).to(.15, -1.68), 2.6, 3.0, 0, maxlen=9, cc=0, bev=.012), M @ T(0, 2.70, 8.45)); g.put(quadpatch([(-1.3, 2.7, 8.5), (1.3, 2.7, 8.5), (1.3, 2.7, I), (-1.3, 2.7, I)], m), M); e_ = eave_prof(m, 0, 5.98, .34, .30, .06); e_.to(-.1, 6.28); g.put(sweep(e_, u_path(-1.9, 1.9, 8.4, 8.62), maxlen=9, bev=.012), M); g.put(lo(lambda: kudu(1.0, k, d=.2), 0), M @ T(0, 6.62, 8.55))
    # doors front and back: carved jamb outside the clear 6 x 7
    for M in (0, pi):
        A = R('y', M); pr = Prof(.86, -.3, k).to(.86, .12).to(.74, .12, trim=ROPE).to(.72, .04).to(.46, .04, trim=PETAL).to(.44, .14).to(.34, .14, trim=BEADS).to(.32, .06).to(.0, .06, trim=CREEP).to(0, -1.84).to(.15, -1.84).to(.15, -1.72); g.put(sweep(pr, [(3., 0, 8.5), (3., 7., 8.5), (-3., 7., 8.5), (-3., 0, 8.5)], up=(0, 0, 1), maxlen=1.8, cc=0, bev=.014, uq=.25), A); g.put(kudu(1.1, k, d=.24), A @ T(0, 7.55, 8.62)); g.put(kirti(1.5, (3000, 900, 160), k), A @ T(0, 8.95, 8.72)); g.put(quadpatch([(-3., 7., I), (3., 7., I), (3., 7., 8.5), (-3., 7., 8.5)], m, nu=3), A)
    # chamber
    for a in range(4):
        A = R('y', a * pi / 2 + pi); F = Geo(); hole = [(-3., 3., 0, 7.)] if a % 2 == 0 else [(-1.3, 1.3, 2.7, 5.7)]; h_ = hole[0]
        for r in ((-I - .03, h_[0], 0, 7.6), (h_[1], I + .03, 0, 7.6), (h_[0], h_[1], h_[3], 7.6)) + (((h_[0], h_[1], 0, h_[2]),) if h_[2] > 0 else ()): F.put(ashlar(*r, -I, .10, m, rng, .62, 1.3, .012, .010))
        for r in ((-I - .03, h_[0], 0, 7.6), (h_[1], I + .03, 0, 7.6), (h_[0], h_[1], h_[3], 7.6)) + (((h_[0], h_[1], 0, h_[2]),) if h_[2] > 0 else ()): F.put(backing(*r, -I - .04, m))
        for x in ((-6.2, -4.7, -3.42, 3.42, 4.7, 6.2) if a % 2 == 0 else (-6.2, -4.2, -1.95, 1.95, 4.2, 6.2)): F.put(pilaster(.50, .22, 7.0, m), T(x, 0, -I - .03))
        F.put(sweep(Prof(-.3, 7.0, m).to(.10, 7.0).to(.10, 7.10, trim=BEADS).to(.05, 7.12).to(.05, 7.54, trim=KIRTI).to(.12, 7.58).to(.12, 7.72).to(.30, 7.80).to(.30, 7.95).to(-.3, 7.95), [(-I, 0, -I), (I, 0, -I)], maxlen=3.4, bev=.012)); g.put(F, A)
    # corbelled ceiling: squinch slabs then diminishing cusped rings, lotus boss
    ro = 6.45; [g.put(spandrel(6.6, ro, 7.95, m), R('y', q * pi / 2)) for q in range(4)]
    nr = 9; rr = np.array([ro * (1 - (i / nr)) ** .80 + .55 * (i / nr) for i in range(nr + 1)]); yy = np.array([7.95 + 6.6 * (i / nr) ** .92 for i in range(nr + 1)])
    for i in range(nr):
        r0, r1, y, y1 = rr[i], rr[i + 1], yy[i], yy[i + 1]; n = max(8, 40 - 4 * i); per = (4, 2, 0)[Q.lod]; dep = .36 * 2 * pi * r1 / n; p = Prof(r1, y1 + .02, m); p.arc(r1 + .04, y + .10, -.22, 4).to(r1 + .10, y).to(r1 + .32, y).to(r1 + .34, y + .03).to(max(r1 + .36, r0 - .06), y + .03, trim=(SPETAL if i % 2 else BEADS) if Q.lod < 2 and r0 - r1 > .5 else None).to(r0 + .02, y).to(r0 + .5, y)
        def mod(th, Y, r, r1=r1, dep=dep, n=n): f = np.clip(1 - (r - r1) / .2, 0, 1); return r + dep * f * np.abs(np.sin(th * n / 2)) ** .8
        g.put(lathe(p, n * per if per else 14, keepn=True, mod=mod if per else None, sm=44, bev=.012, uq=.5, tol=.03))
    g.put(lathe(Prof(0, 13.55, m).arc(.42, 13.95, .4, 5).to(.30, 14.15).to(.55, 14.3).to(.60, 14.5).to(1.2, 14.6), 24, sm=50)); g.put(bud(.30, 1.0, k, n=10), T(0, 12.75, 0))
    # ---- superstructure
    y0 = Y0; IT = []; tp = .40
    for w, h, Ms, kw in main_cluster(): s = spire(w, h, b, top=tp, fin=GOLD if kw.get('tier', 0) == 0 else None, **kw); IT.extend((s, M, w, h, tp) for M in Ms)
    put_spires(g, IT, lambda v: (v[:, 1] < 14.7) & (np.hypot(v[:, 0], v[:, 2]) < np.interp(v[:, 1], yy, rr) + .16))
    if fine(1): # little kutas filling the ledge
        kt = lo(lambda: kuta(1.15, 1.7, b, mini=True), 2 if Q.lod == 0 else 1); [g.put(kt, R('y', a * pi / 2) @ T(sx * x, y0 - .02, z)) for a in range(4) for sx in (-1, 1) for x, z in ((4.75, 7.35), (2.35, 7.75))]
    # sukanasa: the great horseshoe window over the entrance
    g.put(sweep(Prof(-.5, 0, b).to(.16, 0).to(.16, .22).to(.08, .26).to(.08, .62, trim=GEESE).to(.16, .66).to(.16, .80).to(0, .84).to(0, 2.0).to(-3, 2.0), u_path(-2.35, 2.35, 4.5, 8.05), maxlen=2.4, cc=.03, bev=.02), T(0, y0, 0)); [g.put(pilaster(.36, .14, 1.14, b, trim=False), T(x, y0 + .84, 8.04)) for x in (-2.1, -1.2, 1.2, 2.1)]; g.put(tilepatch(-.9, .9, .88, 1.96, 0, b, DIAPER), T(0, y0, 8.07)); e_ = eave_prof(b, 0, 2.0, .34, .34, .07); e_.to(-3, 2.34); g.put(sweep(e_, u_path(-2.35, 2.35, 4.5, 8.05), maxlen=2.4, cc=.02, bev=.015), T(0, y0, 0)); big = great_kudu(3.7, b, .62, 20); g.put(big, T(0, y0 + 3.72, 7.75)); g.put(extrude([(1.55 * cos(a), 3.72 + 1.55 * sin(a)) for a in np.linspace(-.7, pi + .7, sg(24, 9))], 4.0, 7.76, b), T(0, y0, 0)); g.put(tilepatch(-.62, .62, -.62, .62, 0, b, LOTUS), T(0, y0 + 3.72, 8.62)) if False else None; g.put(kirti(1.25, (3000, 700, 120), b), T(0, y0 + 5.70, 7.95)); [g.put(makara(1.15, (2400, 600, 110), b), T(s * 2.05, y0 + 2.75, 7.75) @ R('y', s * pi / 2)) for s in (-1, 1)]
    # bring the finial to exactly 44 m
    f = g.flat(); y = f['v'][:, 1]; top = y.max(); lim = y0 + 1.0 + 27.4; f['v'][:, 1] = np.where(y > lim, lim + (y - lim) * (44 - lim) / (top - lim), y); return g
def shikhara_main_empties(): return {'socket.01': (0, 0, 7.65), 'socket.02': (0, 0, -7.65), 'lamp.01': (0, 12.4, 0), 'lamp.02': (-2.45, 3.2, 8.9), 'lamp.03': (2.45, 3.2, 8.9), 'fx.01': (0, 13.4, 0), 'fx.02': (6.7, 4.2, 0), 'fx.03': (-6.7, 4.2, 0), 'fx.04': (0, 13.35, 8.7)}

def shikhara_small():
    """Subsidiary shrine, 5 x 13 x 5: moulded base, porch doorway 1.2 x 2.2 into a dark cell with an empty lotus stand, single latina spire with one urushringa a side."""
    g = Geo(); m = GRAN; b = BUFF; k = SCH; rng = rs(111); a = 1.95; w, h = 1.2, 2.2; pl = [(.95, a + .18), (.95, a), (a, a), (a, .95), (a + .18, .95), (a + .18, -.95), (a, -.95), (a, -a), (.95, -a), (.95, -a - .18), (-.95, -a - .18), (-.95, -a), (-a, -a), (-a, -.95), (-a - .18, -.95), (-a - .18, .95), (-a, .95), (-a, a), (-.95, a), (-.95, a + .18)]; full = np.array(pl[-1:] + pl[:-1] if False else [(-.95, a + .18)] + pl[:-1], float); run = np.array([(w / 2 + .26, a + .18)] + pl + [(-w / 2 - .26, a + .18)], float)
    sw = dict(maxlen=1.0, cc=.018, bev=.012, uq=.25, joints=[.7 + .95 * i for i in range(20)] if fine(0) else None, rng=rng)
    y1 = 3.15; g.put(sweep(Prof(-.3, 0, m).to(.37, 0).to(.37, .16).to(.32, .18).to(.32, .23).ogee(.16, .44, 6, trim=PETAL).to(.16, .48).to(.20, .50).arc(.20, .68, .7, 6).to(.14, .70).to(.08, .72).to(.08, .97, trim=ELEPH).to(.14, 1.0).to(.14, 1.06).to(0, 1.10).to(0, 1.95).to(.05, 1.98).to(.05, 2.10, trim=DIAM).to(0, 2.13).to(0, y1 - .32).to(.05, y1 - .30).to(.05, y1).to(-.3, y1), run, caps=(True, True), **sw))
    A = lambda s: R('y', s * pi / 2)
    for q in (1, 2, 3): # blind niches on the three closed sides
        N_ = Geo(); N_.put(tilepatch(-.36, .36, 0, .95, .04, m, NICHE)); N_.put(frame(Prof(.10, -.02, m).to(.10, .10).to(.03, .12).to(0, .08).to(0, 0), .72, .95, 0, maxlen=9, cc=0, bev=.006)); e_ = eave_prof(m, 0, 1.02, .14, .15, .03); e_.to(-.1, 1.17); N_.put(sweep(e_, u_path(-.52, .52, 0, .12), maxlen=9, bev=.006)); N_.put(kudu(.42, m, d=.10), T(0, 1.32, .02)); g.put(N_, A(q) @ T(0, 1.14, a + .18)); [g.put(pilaster(.20, .08, y1 - .32 - 1.1, m, trim=False), A(q) @ T(s * 1.45, 1.1, a - .01)) for s in (-1, 1)]
    [g.put(pilaster(.20, .08, y1 - .32 - 1.1, m, trim=False), T(s * 1.45, 1.1, a - .01)) for s in (-1, 1)]
    y0 = .50 # cell floor
    pr = Prof(.30, -.10, k).to(.30, .14).to(.24, .14, trim=ROPE).to(.22, .08).to(.11, .08, trim=PETAL).to(.09, .13).to(.0, .13, trim=CREEP).to(0, -.45); g.put(frame(pr, w, h, a + .18, maxlen=1.2, cc=0, bev=.007), T(0, y0, 0)); g.put(box(-.95, .95, y0 + h + .28, y1, a - .3, a + .18, m)); g.put(kudu(.36, k, d=.09), T(0, y0 + h + .16, a + .31)); [g.put(box(min(s * .6, s * .95), max(s * .6, s * .95), 0, y1, a - .30, a + .16, m)) for s in (-1, 1)]
    for i in range(3): g.put(box(-.85 + .12 * i, .85 - .12 * i, i * y0 / 3, (i + 1) * y0 / 3, a, a + .55 - .13 * i - (.0 if i == 0 else .02), m, .012, chips=1, rng=rng)) if Q.lod < 2 else None
    g.put(box(-.96, .96, 0, y0 - .004, a - .3, a + .31, m, .012))
    # cell
    I = 1.35; C_ = [((-I, y0, -I), (I, y0, -I), (I, 2.9, -I), (-I, 2.9, -I)), ((-I, y0, a - .25), (-I, y0, -I), (-I, 2.9, -I), (-I, 2.9, a - .25)), ((I, y0, -I), (I, y0, a - .25), (I, 2.9, a - .25), (I, 2.9, -I)), ((-I, y0, a + .2), (I, y0, a + .2), (I, y0, -I), (-I, y0, -I)), ((-I, 2.9, -I), (I, 2.9, -I), (I, 2.9, a), (-I, 2.9, a))]; [g.put(quadpatch(c, m, nu=2, nv=2)) for c in C_]; [g.put(quadpatch([(s * .6, y0, a - .25), (s * I, y0, a - .25), (s * I, 2.9, a - .25), (s * .6, 2.9, a - .25)][::(1 if s < 0 else -1)], m)) for s in (-1, 1)]; g.put(quadpatch([(.6, y0 + h, a - .25), (-.6, y0 + h, a - .25), (-.6, 2.9, a - .25), (.6, 2.9, a - .25)], m))
    p = Prof(.1, y0, k).to(.46, y0).to(.46, y0 + .10).to(.36, y0 + .16).arc(.26, y0 + .32, -.3, 4).arc(.44, y0 + .50, -.35, 5, trim=PETAL).to(.44, y0 + .56).to(0, y0 + .56); g.put(lathe(p, 24, sm=44), T(0, 0, -.55))
    # cornice and spire
    e = eave_prof(m, .05, y1, .26, .34, .06); e.to(.0, y1 + .34).to(.0, y1 + .52, trim=SPETAL).to(-.34, y1 + .52); g.put(sweep(e, full, closed=True, **sw)); [g.put(kudu(.34, m, d=.08, segs=1), A(q) @ T(x, y1 + .15, a + .18 + .16) @ R('x', -.6)) for q in range(4) for x in (-.6, 0, .6)] if fine(1) else None; g.put(box(-1.9, 1.9, y1 + .4, y1 + .55, -1.9, 1.9, b))
    ys = y1 + .50; tp = .40; IT = []
    for w_, h_, Ms, kw in small_cluster(): s = spire(w_, h_, b, top=tp, fin=GOLD if kw.get('tier', 0) == 0 else None, **kw); IT.extend((s, M, w_, h_, tp) for M in Ms)
    put_spires(g, IT); g.put(great_kudu(1.10, b, .20, 12), T(0, ys + .50, 2.36)); g.put(box(-.62, .62, ys - .02, ys + .12, 1.9, 2.44, b, .012)); g.put(box(-.46, .46, ys, ys + .86, 1.9, 2.37, b)); g.put(kirti(.44, (1600, 400, 80), b), T(0, ys + 1.12, 2.38)) if fine(1) else None
    f = g.flat(); y = f['v'][:, 1]; top = y.max(); lim = ys + 5.95; f['v'][:, 1] = np.where(y > lim, lim + (y - lim) * (13 - lim) / (top - lim), y); return g
def shikhara_small_empties(): return {'lamp.01': (0, 1.25, -.1), 'lamp.02': (0, 1.12, -.55), 'socket.01': (0, 1.06, -.55)}
