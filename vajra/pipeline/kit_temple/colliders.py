"""<piece>_COL: closed low hulls for physics, also the ray-tracing proxy. Small steps become ramps; passages, doors and the great chamber stay open."""
from tk import *
from towers import curve, main_cluster, small_cluster, BASE, Y0
def B(*b): return colbox(*b)
def U(*gs):
    g = Geo(); [g.put(x) for x in gs]; return g
def loft(secs): return colloft(secs)
def rings(n, rows, phase=0.): return colloft([(y, ngon(n, r, phase)) for y, r in rows])
def sq(hx, hz=None): return rect(hx, hz or hx)
def pillar(rows, extra=()): return U(colloft([(y, sq(h)) for y, h in rows]), *extra)
S4 = pi / 4
def flip(g): f = g.flat(); V, t = f['v'], f['t'][:, ::-1]; return Geo().add(V, t, boxuv(V, t), GRAN, 0., 20.)

def pillar_square(): return pillar([(0, .45), (.30, .45), (.42, .33), (3.55, .31), (3.9, .43), (4.5, .45)])
def pillar_turned(): return U(B(-.45, .45, 0, .42, -.45, .45), rings(8, [(.42, .36), (1.0, .33), (3.4, .31), (3.55, .40), (4.0, .43), (4.15, .40)], pi / 8), B(-.45, .45, 4.1, 4.5, -.45, .45))
def pillar_yali(): return U(B(-.7, .7, 0, .7, -.9, .9), B(-.36, .36, .7, 3.9, -.85, .0), colloft([(.7, rect(.42, .40)), (1.7, rect(.40, .36)), (2.9, rect(.34, .30)), (3.6, rect(.40, .30))]).put(Geo()).copy() if False else B(-.38, .38, .7, 3.6, .0, .72), colloft([(3.6, rect(.42, .6)), (4.1, rect(.68, .88)), (4.5, rect(.70, .90))]))
def bracket(): return U(colloft([(0, sq(.42)), (.30, sq(.45)), (.6, sq(.45))]), colloft([(.12, rect(.62, .20)), (.42, rect(1.0, .26)), (.6, rect(1.0, .26))]), colloft([(.12, rect(.20, .62)), (.42, rect(.26, 1.0)), (.6, rect(.26, 1.0))]))
def beam_3(): return B(-1.5, 1.5, 0, .6, -.35, .35)
def beam_6(): return B(-3, 3, 0, .6, -.35, .35)
def roof_slab_6(): return B(-3, 3, 0, .6, -3, 3)
def ceiling_lotus(): # a dish, so light and rays read the corbelling
    g = U(B(-3, 3, .70, .8, -3, 3)); inner = [(0.02, 2.75), (.30, 2.0), (.55, 1.1), (.70, .35)]; g.put(flip(colloft([(y, ngon(12, r, pi / 12)) for y, r in inner], cap=False)))
    for a in range(4): g.put(U(B(-3, 3, 0, .7, 2.75, 3)), R('y', a * pi / 2))
    return g.put(rings(8, [(.25, .10), (.45, .35), (.72, .4)]))
def plinth_3(): return colloft([(0, sq(1.5, .6)), (.32, sq(1.5, .6)), (.5, sq(1.5, .5)), (1.2, sq(1.5, .47)), (1.35, sq(1.5, .58)), (1.5, sq(1.5, .58))])
def plinth_corner(): return colloft([(0, sq(.6)), (.32, sq(.6)), (.5, sq(.5)), (1.2, sq(.47)), (1.35, sq(.58)), (1.5, sq(.58))])
def wall_3(): return U(B(-1.5, 1.5, 0, 4.5, -.35, .30), B(-1.5, 1.5, 0, .55, -.35, .40))
def wall_niche_3(): return U(B(-1.5, 1.5, 0, 4.5, -.35, .30), B(-1.5, 1.5, 0, .55, -.35, .42), B(-.72, .72, .9, 3.4, .30, .42))
def wall_jali_3(): return U(B(-1.5, 1.5, 0, 1.2, -.35, .40), B(-1.5, 1.5, 3.4, 4.5, -.35, .35), B(-1.5, -.9, 1.2, 3.4, -.35, .34), B(.9, 1.5, 1.2, 3.4, -.35, .34), B(-.9, .9, 1.2, 3.4, -.06, .06))
def door_3(): return U(B(-1.5, -.8, 0, 4.5, -.35, .42), B(.8, 1.5, 0, 4.5, -.35, .42), B(-.8, .8, 2.7, 4.5, -.35, .42))
def door_grand(): return U(B(-3, -1.5, 0, 7, -.75, .75), B(1.5, 3, 0, 7, -.75, .75), B(-1.5, 1.5, 4.8, 7, -.75, .75))
def cornice_3(): V = [(-.6, 0), (.05, 0), (.60, .18), (.60, .30), (.30, .62), (.25, .8), (-.6, .8)]; g = extrude([(-z, y) for z, y in V][::-1], -1.5, 1.5, GRAN); return Geo().put(g, R('y', -pi / 2))
def parapet_3(): return U(B(-1.5, 1.5, 0, .75, -.45, .45), *[colloft([(.75, sq(.42, .40)), (1.0, sq(.40, .38)), (1.4, sq(.10, .10))]).put(Geo()) for _ in (0,)][:0], *[Geo().put(colloft([(.75, sq(w, .38)), (1.05, sq(w * .9, .34)), (1.32, sq(w * .7, .10))]), T(x, 0, 0)) for x, w in ((-1.05, .40), (0, .62), (1.05, .40))])
def kakshasana_3(): return U(B(-1.5, 1.5, 0, .48, -.45, .40), Geo().put(ramp(-1.5, 1.5, .48, 1.1, .10, .46), I4) if False else B(-1.5, 1.5, .48, 1.1, .22, .46))
def stair_3(): return U(ramp(-1.5, 1.5, 0, 1.5, -1.05, 1.35), B(-1.5, 1.5, 0, 1.5, -1.35, -1.05))
def stair_grand_9():
    g = U(ramp(-4.5, 4.5, 0, 1.5, -1.05, 1.35), B(-4.5, 4.5, 0, 1.5, -1.35, -1.05))
    for s in (-1, 1): x0, x1 = sorted((s * 3.95, s * 4.5)); g.put(ramp(x0, x1, .45, 1.95, -1.05, 1.35)); g.put(B(x0, x1, 0, .5, 1.0, 1.35)); g.put(B(x0, x1, 0, 1.95, -1.35, -1.05))
    return g
def floor_3a(): return B(-1.5, 1.5, 0, .3, -1.5, 1.5)
floor_3b = floor_3c = floor_3a
def torana():
    g = Geo()
    for s in (-1, 1): g.put(U(B(-.58, .58, 0, .95, -.58, .58), rings(8, [(.95, .36), (4.3, .34)], pi / 8), B(-.60, .60, 4.3, 5.0, -.35, .35)), T(s * 2.2, 0, 0))
    th = np.linspace(0, pi, 9); o, i = [(2.95 * cos(a), 5.0 + 1.45 * sin(a)) for a in th], [(1.75 * cos(a), 5.0 + .75 * sin(a)) for a in th]
    for a in range(8): g.put(extrude([o[a], o[a + 1], i[a + 1], i[a]], -.22, .22, GRAN))
    return g.put(B(-.45, .45, 6.3, 6.95, -.30, .30))
def gopuram():
    g = Geo(); a = 2.0
    for s in (-1, 1): g.put(B(*sorted((s * a, s * 10.0)), 0, 1.45, -6.0, 6.0)); g.put(B(*sorted((s * a, s * 9.72)), 1.45, 2.9, -5.75, 5.75)); g.put(B(*sorted((s * a, s * 9.6)), 2.9, 7.35, -5.6, 5.6))
    g.put(B(-a, a, 6.0, 7.35, -5.6, 5.6)); [g.put(B(-a, a, 5.45, 6.0, z - .3, z + .3)) for z in (-3.6, -1.2, 1.2, 3.6)]; g.put(colloft([(7.35, sq(9.6, 5.6)), (7.6, sq(10.05, 6.05)), (8.4, sq(9.6, 5.6)), (8.69, sq(9.55, 5.55))]))
    y = 8.69; X, Z = 9.42, 5.42; hs = [3.75, 3.30, 2.90, 2.55, 2.25]; k = (25.35 - y) / sum(hs)
    for i, h in enumerate(hs):
        h *= k; w = 1.30 - .11 * i; hr = h * .47; g.put(colloft([(y, sq(X - .1, Z - .1)), (y + hr * .55, sq(X - .1, Z - .1)), (y + hr * .95, sq(X - w * .5, Z - w * .5)), (y + hr, sq(X - w * .6, Z - w * .6))])); g.put(colloft([(y, sq(X - w - .2, Z - w * .8 - .2)), (y + h * .62, sq(X - w - .2, Z - w * .8 - .2)), (y + h * .70, sq(X - w * .75, Z - w * .6)), (y + h * .84, sq(X - w - .1, Z - w * .8 - .1))]))
        bw = (1.9 - .16 * i) * .5 + .25; g.put(B(-bw, bw, y, y + h * 1.0, -(Z - .15), Z - .15)); y += h * .83 if False else h * .56 + h * .07 + h * .20; X -= 1.05; Z -= .70
    L, r = X - .15, Z - .30; g.put(colloft([(y, sq(X - .4, Z - .5)), (y + 1.06, sq(X - .4, Z - .5))])); y += 1.06; th = np.linspace(-.1 * pi, 1.1 * pi, 9); g.put(extrude(np.stack([r * 1.05 * np.cos(th) * (1 - .2 * np.clip(np.sin(th), 0, 1) ** 3), y + 4.05 * np.clip(.26 + .74 * np.sin(th), 0, 1)], 1), -L, L, GRAN), R('y', pi / 2)); yk = y + 4.1; [g.put(rings(6, [(yk, .22), (yk + .55, .34), (yk + 1.0, .12), (32., .03)]), T(x, 0, 0)) for x in np.linspace(-L * .9, L * .9, 7)]
    return g
def spire_col(w, h, tier=0):
    n = (7, 3, 3)[tier]; P = np.array([(-.72, 1), (.72, 1), (1, .72), (1, -.72), (.72, -1), (-.72, -1), (-1, -.72), (-1, .72)], float) if tier == 0 else sq(1.); r = w * .40 * 1.36; y = h + .2 * w; S_ = [(t * h, P * w * .97 * curve(t)) for t in np.linspace(0, 1, n) ** .85]
    if tier == 2: S_ = [S_[0], (h * .62, sq(w * .97 * curve(.62))), S_[2]]; return colloft(S_ + [(y + 1.2 * w, sq(r * .04))])
    return colloft(S_).put(rings(8, [(y - .05 * w, r * .6), (y + .2 * w, r), (y + .44 * w, r * .5), (y + 1.2 * w, r * .05)], pi / 8) if tier == 0 else rings(5, [(y, r * .75), (y + .24 * w, r), (y + 1.2 * w, r * .05)]))
def shikhara_main():
    g = Geo(); I = 6.7
    for sx in (-1, 1):
        for sz in (-1, 1): g.put(B(*sorted((sx * 5.9, sx * 7.82)), 0, 2.7, *sorted((sz * 5.9, sz * 7.82)))); g.put(B(*sorted((sx * 5.9, sx * 7.4)), 2.7, 7.6, *sorted((sz * 5.9, sz * 7.4)))); g.put(B(*sorted((sx * 3.0, sx * 5.9)), 0, 2.7, *sorted((sz * I, sz * 8.6)))); g.put(B(*sorted((sx * 3.0, sx * 5.9)), 2.7, 7.6, *sorted((sz * I, sz * 8.2))))
        g.put(B(*sorted((sx * I, sx * 8.6)), 0, 2.7, -5.9, 5.9)); g.put(B(*sorted((sx * I, sx * 8.25)), 2.7, 7.6, -5.9, 5.9))
    for a in range(4):
        F = Geo()
        if a % 2 == 0: F.put(B(-3, 3, 7.0, 7.6, I, 8.6))
        F.put(B(-7.4, 7.4, 7.6, 9.66, 6.4, 7.5)); F.put(B(-5.9, 5.9, 7.6, 9.66, 7.5, 8.25)); g.put(F, R('y', a * pi / 2))
    q = [(7.95, 6.6), (9.6, 5.5), (11.6, 3.9), (13.4, 2.0), (14.3, .7)]; g.put(flip(colloft([(y, sq(r)) for y, r in q])))
    for w, h, Ms, kw in main_cluster(): c = spire_col(w, h, kw.get('tier', 0)); [g.put(c, M) for M in Ms]
    g.put(B(-2.35, 2.35, 9.62, 12.0, 6.6, 8.05)); g.put(extrude([(2.1, 12.0), (1.9, 13.4), (1.2, 14.8), (0, 15.9), (-1.2, 14.8), (-1.9, 13.4), (-2.1, 12.0)], 7.3, 8.1, GRAN))
    f = g.flat(); y = f['v'][:, 1]; lim = Y0 + 28.4; f['v'][:, 1] = np.where(y > lim, lim + (y - lim) * (44 - lim) / (y.max() - lim), y); return g
def shikhara_small():
    g = Geo(); a = 2.13; y0 = .5
    for s in (-1, 1): g.put(B(*sorted((s * .6, s * 2.3)), 0, 1.0, 1.70, 2.35)); g.put(B(*sorted((s * .6, s * 2.05)), 1.0, 3.15, 1.70, 2.13)); g.put(B(*sorted((s * 1.35, s * 2.3)), 0, 1.0, -2.3, 1.70)); g.put(B(*sorted((s * 1.35, s * 2.1)), 1.0, 3.15, -2.1, 1.70))
    g.put(B(-1.35, 1.35, 0, 3.15, -2.2, -1.35)); g.put(B(-1.35, 1.35, 0, .5, -1.35, 2.2)); g.put(B(-1.35, 1.35, 2.7, 3.15, -1.35, 2.13)); g.put(ramp(-.85, .85, 0, .5, 1.95, 2.55)); g.put(colloft([(3.15, sq(2.1)), (3.25, sq(2.42)), (3.5, sq(2.1)), (3.66, sq(2.1))])); g.put(B(-.44, .44, .5, 1.06, -.99, -.11))
    for w, h, Ms, kw in small_cluster(): c = spire_col(w, h, kw.get('tier', 0)); [g.put(c, M) for M in Ms]
    g.put(rings(6, [(11.0, .25), (11.7, .45), (12.3, .2), (13.0, .03)])); return g
def deepa_stambha(): return U(B(-1.2, 1.2, 0, .45, -1.2, 1.2), rings(8, [(.45, .98), (7.9, .56), (8.2, .30), (8.7, .60), (8.91, .62)], pi / 8))
def dhvaja_stambha(): return U(B(-.5, .5, 0, 1.0, -.5, .5), rings(6, [(1.0, .22), (9.4, .13), (12., .05)]), B(-.10, .45, 9.3, 11.2, -.12, .12) if False else B(-.45, .45, 9.4, 11.0, -.10, .10))
def forge_hearth():
    g = U(rings(12, [(0, 2.5), (1.0, 2.35)], pi / 12)); g = U(B(-2.5, 2.5, 0, 1.0, -2.5, 2.5)); g.put(B(-3.5, 3.5, 0, .35, -2.5, 2.5)); g.put(colloft([(1.0, sq(2.2, 1.0)), (3.0, sq(1.9, .85)), (5.0, sq(1.2, .7))]), T(0, 0, -1.5)); return g
def bellows(): return U(B(-.95, .95, 0, 1.2, -1.45, 1.1), B(-.95, -.75, 0, 2.4, .8, 1.1), B(.75, .95, 0, 2.4, .8, 1.1), B(-.95, .95, 2.2, 2.4, .8, 1.1), B(-.12, .12, .42, .62, 1.1, 1.5))
def anvil(): return U(rings(8, [(0, .40), (.45, .36)], pi / 8), B(-.32, .32, .45, .8, -.18, .18), B(-.6, .6, .62, .8, -.10, .10))
def bell_large(): return rings(10, [(0, .45), (.12, .42), (.35, .30), (.75, .27), (.88, .12), (1.22, .06)])
def bell_small(): return rings(8, [(0, .13), (.05, .115), (.18, .085), (.24, .04), (.34, .03)])
def bell_large_clapper(): return rings(6, [(-.82, .05), (-.68, .085), (-.55, .03), (.03, .03)])
def bell_small_clapper(): return rings(5, [(-.24, .012), (-.20, .022), (-.16, .008), (.01, .008)])
def lamp_hanging(): return U(rings(8, [(.05, .05), (.17, .14), (.24, .04), (.32, .08), (.39, .20), (.42, .03), (.65, .03)]), rings(4, [(.65, .012), (1.6, .012)]))
def diya(): return rings(8, [(0, .025), (.036, .044)])
def rubble_a(): return colloft([(0, ngon(8, 1.05)), (.35, ngon(8, .85, .2)), (.72, ngon(8, .35, .4))])
def rubble_b(): return colloft([(0, ngon(8, 1.05) * (1.1, .9)), (.25, ngon(8, .8, .2) * (1.1, .9)), (.42, ngon(8, .4, .3))])
def rubble_c(): return colloft([(0, ngon(8, .85)), (.12, ngon(8, .6, .2)), (.24, ngon(8, .25))])
def broken_pillar_a(): return pillar([(0, .45), (.30, .45), (.42, .33), (2.0, .31), (2.18, .20)])
def broken_pillar_b(): return U(Geo().put(B(-.68, .68, 0, .68, -.33, .33), T(-.72, 0, -.05) @ R('y', .12)), Geo().put(B(-.42, .42, 0, .95, -.45, .45), T(.98, 0, .12) @ R('y', -.35)))
