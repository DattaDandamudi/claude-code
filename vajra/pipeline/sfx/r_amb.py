"""Beds: stereo loops, one file each so that a chapter only loads what it hears. The runtime mixes two or three of them by mood and scatters single birds, drops and gusts on top."""
from kit import *
BEDS = {}
def bed(id, L, lufs=-26, ch=None, q=80, **m):
    def deco(fn): SETS['amb_' + id] = dict(q=q, lazy=1); return sound('amb_' + id, 1, dict(bank='amb_' + id, bus='ambience', ch=2, loop=L, lufs=lufs, pk=-3, sp=0, pri=10, lim=1, rvb=0, rv=0, gv=0, **m))(fn)
    return deco
def S2(f): return np.stack([f(), f()])           # two independent sides
def ms(x, w): m = (x[0] + x[1]) / 2; s = (x[0] - x[1]) / 2 * w; return np.stack([m + s, m - s])
def st(x, k=1.): return x * (k / (np.sqrt((x ** 2).mean()) + 1e-9)) * .1          # by level
def each(f, x): return np.stack([f(c) for c in x])
def gusts(n, hz, lo=.35): g = .5 + .5 * lfn(n, hz); return lo + (1 - lo) * np.clip(g, 0, 1.2) ** 1.6
def wind(n, f=(180, 620), hz=.18, slope=-2.5, whistle=0., air=.2):
    """wind is what it touches: a body band, a hiss band and optional edges that whistle, all driven by one slow gust"""
    g = gusts(n, hz); out = []
    for k in range(2):
        c = np.exp(np.log(f[0]) + (np.log(f[1]) - np.log(f[0])) * np.clip(g + .12 * lfn(n, .9), 0, 1.2)); y = svf(noise(n, slope), c, .8) * g * 2 + air * svf(noise(n, -1), c * 4.2, .8) * g ** 1.5 * 1.6
        if whistle: y = y + whistle * (svf(noise(n, -1), c * 1.9, 22) + .6 * svf(noise(n, -1), c * 2.83, 30)) * g ** 2 * 6
        out.append(y)
    return np.stack(out)
def scatter(n, rate, fn): # single grains thrown left and right
    y = np.zeros((2, n + SR)); t = 0.
    while True:
        t += float(rng.exponential(1 / rate)); i = int(t * SR)
        if i >= n: return y[:, :n]
        g = fn(); p = u(.1, .9); m = len(g); y[0, i:i + m] += g[:SR] * np.cos(p * np.pi / 2); y[1, i:i + m] += g[:SR] * np.sin(p * np.pi / 2)
def R2(i, a, L, lo=60, hi=15000): x = rec(i, a, a + L, ch='st'); return each(lambda c: bp(c, lo, hi), x)
def fit(x, n): return x[:, :n] if x.shape[1] >= n else np.concatenate([x, x[:, ::-1]], 1)[:, :n]

@bed('dust', 22, -27)
def _(i): # the plain: thin dry wind, sand ticking on clay
    n = N(25); return st(wind(n, (150, 480), .16, -2.5, .05, .35)) + .35 * st(fit(R2(156414, 20, 25, 120, 9000), n)) + .18 * st(scatter(n, 60, lambda: tick(.004, 3000, 11000, .002) * lu(.05, 1)))
@bed('insects', 20, -28)
def _(i): n = N(23); return st(fit(R2(690626, 12, 23, 1400), n)) + .45 * st(fit(R2(130412, 30, 23, 2200), n)) + .25 * st(wind(n, (140, 330), .12))
@bed('night', 20, -30)
def _(i): n = N(23); return st(fit(each(lambda c: denoise(c, k=1.2, minG=.25), R2(417872, 8, 23, 900, 12000)), n)) + .5 * st(fit(R2(165526, 10, 23, 90, 1200), n)) + .2 * st(wind(n, (110, 260), .1))
@bed('well', 22, -28)
def _(i): # air standing in a stone shaft: a hollow note, far water
    n = N(25); x = S2(lambda: noise(n, -3)); f = (58, 87, 131, 196); y = each(lambda c: sum(svf(c, np.full(n, k) * (1 + .01 * lfn(n, .5)), 9) * g for k, g in zip(f, (1, .8, .5, .25))), x) * (.75 + .25 * lfn(n, .25)); return st(y) * .8 + .3 * st(wind(n, (160, 340), .13)) + .28 * st(fit(R2(653597, 20, 25, 400, 7000), n))
@bed('hall', 22, -29)
def _(i): n = N(25); x = S2(lambda: noise(n, -3)); y = each(lambda c: sum(svf(c, np.full(n, k) * (1 + .008 * lfn(n, .4)), 7) * g for k, g in zip((46, 73, 110, 164, 247), (1, .9, .6, .35, .2))), x) * (.8 + .2 * lfn(n, .2)); return st(y) + .35 * st(wind(n, (130, 300), .1, -2.5, .1))
@bed('forge', 20, -24)
def _(i): # a mountain's hearth: slag turning over, draught in the flue
    n = N(23); return st(fit(R2(883450, .6, 23, 35, 4200), n)) + .5 * st(fit(R2(474849, 0, 20, 60, 6000), n)) + .5 * st(each(lambda c: svf(c, 118 * (1 + .02 * lfn(n, .6)), 6), S2(lambda: noise(n, -2.5)))) + .12 * st(scatter(n, 14, lambda: tick(.01, 1200, 8000, .005) * lu(.05, 1)))
@bed('height', 22, -25)
def _(i): n = N(25); return st(wind(n, (210, 900), .22, -2.2, .16, .35)) + .3 * st(fit(R2(447375, 6, 25, 80, 3000), n)) + .25 * st(fit(R2(331510, 4, 25, 40, 2000), n))
@bed('storm', 22, -20)
def _(i): n = N(25); return st(wind(n, (190, 1100), .34, -2, .22, .5)) + .6 * st(fit(R2(720515, 10, 25, 70, 3500), n)) + .5 * st(S2(lambda: rumble(25., 75, 3)))
@bed('coil', 18, -22)
def _(i): # inside him: seven stolen rivers, and a heart
    n = N(21); t = T(n); hb = np.zeros(n); 
    for k in range(7): hb = at(hb, lp(thud(.5, 40, 1.6, .32, .5), 130), 3. * k + .2)[:n]; hb = at(hb, lp(thud(.45, 35, 1.6, .28, .5), 110), 3. * k + .72, .7)[:n]
    return st(fit(R2(875512, 4, 21, 30, 1400), n)) + .5 * st(fit(R2(336470, 5, 21, 30, 900), n)) + 2.2 * st(np.stack([hb, hb])) + .22 * st(scatter(n, 3, lambda: np.sin(2 * np.pi * np.cumsum(lu(80, 380) * (1 + np.linspace(0, .8, N(.25)))) / SR) * bump(N(.25), .2, 1, 2) * lu(.1, 1)))
@bed('rain', 20, -25)
def _(i): n = N(22); return st(fit(R2(671409, 0, 20.9, 250), n)) + .45 * st(fit(R2(251655, 8, 22, 500), n)) + .2 * st(scatter(n, 22, lambda: np.pad(nrm(bp(noise(N(.03), 0), lu(900, 2600), 6000) * dec(N(.03), .02)), 0) * lu(.1, 1)))
@bed('downpour', 20, -19)
def _(i): n = N(23); return st(fit(R2(463265, 6, 23, 70), n)) + .5 * st(fit(R2(760050, 4, 23, 60), n)) + .3 * st(S2(lambda: lp(noise(n, -3), 420)))
@bed('river', 18, -23)
def _(i): n = N(21); return st(fit(R2(438847, 6, 21, 80, 9000), n)) + .5 * st(fit(R2(609161, 6, 21, 90, 5000), n))
@bed('falls', 18, -19)
def _(i): n = N(21); return st(fit(R2(760050, 8, 21, 40), n)) + .9 * st(S2(lambda: lp(noise(n, -2.5), 520))) * (1 + .12 * lfn(n, .5))
@bed('morning', 22, -28)
def _(i): # after: birds come back one by one
    n = N(25); return st(fit(R2(848844, 12, 25, 900, 12000), n)) + .25 * st(wind(n, (150, 380), .12))
