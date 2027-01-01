"""Places and things: bells, conch, forge, wells, thunder, birds. Bells and lamps are sacred here: they sound clean, unhurried and never as a reward jingle."""
from kit import *
W_ = dict(bank='world', ref=7, max=110, rv=.015, gv=1, pri=5, lim=3, rvb=.9)
@sound('bell_small', 3, W_, lufs=-18, pk=-3, hit=True)
def _(i): # ghanti of the banyan, one real strike and a cast body
    f = [622, 740, 554][i]; s = fade(nrm(hp(rec(444342, .52, 3.5), 300)), .001, 1.6) if i == 0 else nrm(hp(h(182112, i + 2, 6, 1.1, thr=.2, gap=.4, hp_=800), 600)); return mix((nrm(bronze(f, 4.2, 3.6, 7500, .003, .0006)), .75), (s, .16), (tick(.008, 2500, 9000, .004), .2))
@sound('bell_large', 2, dict(W_, ref=14, max=320), lufs=-14, pk=-2, hit=True)
def _(i): s = fade(nrm(rec(760049, .0, 6.3)), .001, 2.5) if i == 0 else 0 * zeros(1); return mix((nrm(bronze([147, 165][i], 8., 7., 2600, .002, .0012)), .8), (s, .4 if i == 0 else 0), (thud(.25, 90, 1.4, .2, .8), .25))
@sound('bell_touch', 2, W_, lufs=-25, pk=-6)
def _(i): return nrm(bronze([880, 1174.7][i], 2.2, 2., 2600, .002, .002))
@sound('conch', 2, dict(W_, ref=18, max=420, pri=8, lim=1), lufs=-15, pk=-2)
def _(i): # shankh, recorded; breath added in front
    s = rec(746592, 1.55, 8.55) if i == 0 else speed(rec(746592, 4.6, 8.55), .943); s = nrm(hp(s, 110)); n = len(s); return mix((s * env(n, [(0, 0), (.03, 1), (.86, 1), (1, 0)]), .9), (svf(noise(n, -1), 900, 1.) * env(n, [(0, 0), (.02, 1), (.1, .25), (1, 0)]), .18))
K = dict(W_, ref=8, max=130)
@sound('forge_hammer', 4, K, lufs=-15, pk=-1.5, hit=True)
def _(i): # sledge, anvil, and the iron hall answering
    s = nrm(hp(h(669696, i * 3, 18, .55, thr=.3, gap=.4, hp_=400), 200)); return mix((thud(.3, 72, 2, .18, 1.2), .9), (s, .5), (nrm(plate([248, 262, 236, 255][i], 1.8, 1.6, 20, 1.3, 9000, .0005)), .5), (nrm(rec('VCSL/Idiophones/Struck Idiophones/Anvil/' + ANV[i % len(ANV)])[:N(1.4)]), .35), (crackle(.5, lambda t: 60 * (1 - t) ** 2 + 1, 3000, 12000), .25, .01))
ANV = sorted(os.path.basename(f) for f in glob.glob(LIB + '/VCSL/Idiophones/Struck Idiophones/Anvil/*.wav')) or ['']
@sound('bellows', 2, K, lufs=-18, pk=-3)
def _(i): n = N(2.4); return mix((svf(noise(n, -2), env(n, [(0, 160), (.35, [620, 540][i]), (.55, 200), (.75, 420), (1, 150)], True), .9) * env(n, [(0, 0), (.3, 1), (.5, .15), (.72, .6), (1, 0)]) * 2.6, .8), (rumble(2.4, 130, 10) * env(n, [(0, 0), (.32, 1), (.55, .2), (1, 0)]), 1.), (nrm(hp(rec(536187, 6.2, 8.4), 200)), .2), (crackle(2., lambda t: 40 * np.sin(np.pi * t)), .35, .4))
@sound('slag', 3, dict(K, max=60), lufs=-20, pk=-3)
def _(i): n = N(1.3); s = nrm(rec(832100, 20 + i * 31, 21.3 + i * 31)); return mix((lp(s, 2600), .7), (bub_(lu(70, 130), .4), .7, .12), (bub_(lu(90, 170), .3), .5, .5), (hp(noise(n, 0), 5000) * bump(n, .3, 1, 1.6), .25))
def bub_(f0, dur): n = N(dur); return np.sin(2 * np.pi * np.cumsum(f0 * (1 + .7 * T(n) / dur)) / SR) * bump(n, .15, 1, 2)
@sound('diya_loop', 1, dict(W_, ref=1.6, max=14, pri=1, lim=5, rvb=.3), lufs=-30, pk=-8, loop=5.)
def _(i): s = rec(680476, 20, 28.); s = nrm(hp(denoise(s), 220)); return s[:N(6.5)] * .5 + svf(noise(N(6.5), -2.5), 300 * (1 + .4 * lfn(N(6.5), 6)), 1) * (.5 + .4 * lfn(N(6.5), 4)) * .5
@sound('fire_loop', 1, dict(W_, ref=4, max=45, pri=2, lim=4, rvb=.4), lufs=-22, pk=-3, loop=8.)
def _(i): s = nrm(hp(rec(848457, 2, 12.5), 60)); n = N(10.); return lp(s, 9000)[:n] * .8 + svf(noise(n, -2.5), 210 * (1 + .5 * lfn(n, 7)), .8) * (.7 + .4 * lfn(n, 5)) * .9
@sound('slag_loop', 1, dict(W_, ref=6, max=55, pri=2, lim=3, rvb=.5), lufs=-22, pk=-3, loop=9.)
def _(i): s = nrm(rec(832100, 90, 102)); return lp(s, 2200) * .7 + rumble(12., 110, 4) * .7 + nrm(rec(474849, 2, 14)) * .25
@sound('water_loop', 1, dict(W_, ref=5, max=60, pri=2, lim=3, rvb=.5), lufs=-22, pk=-3, loop=7.)
def _(i): return nrm(hp(rec(251655, 10, 19.5), 120))
@sound('drip', 8, dict(W_, ref=5, max=50, rv=.1, gv=4, pri=1, lim=4, rvb=1.6), lufs=-24, pk=-4, hit=True)
def _(i): f = lu(520, 1500); return mix((bub2(f, .11), 1), (bub2(f * u(1.6, 2.4), .05), .4, u(.004, .02)), (bub2(f * .6, .16), .3 if i % 2 else .0, u(.06, .14)), (tick(.005, 3000, 9000, .003), .15))
def bub2(f0, dur): n = N(dur); return np.sin(2 * np.pi * np.cumsum(f0 * (1 + 1.3 * (T(n) / dur) ** 1.5)) / SR) * dec(n, dur * .7, .0012)
@sound('pool_rise', 1, dict(W_, ref=14, max=160, pri=8, lim=1), lufs=-16, pk=-2)
def _(i): # the last water in the world remembers how to climb
    n = N(7.); s = nrm(rec(177958, 3, 10)); up = svf(noise(n, -2), env(n, [(0, 140), (1, 1100)], True), .8) * env(n, [(0, 0), (.6, 1), (.85, .9), (1, 0)]) * 2.4; return mix((rumble(7., 70, 3) * env(n, [(0, 0), (.3, 1), (.8, 1), (1, 0)]), 1.2), (up, .7), (lp(nrm(rec(463265, 5, 12)), 2600) * env(n, [(0, 0), (.7, 1), (1, 0)]), .5), *[(bub_(lu(60, 420), lu(.1, .4)), lu(.08, .5), u(.2, 6.4)) for _ in range(90)], (s, .1))
@sound('rock_fall', 3, dict(W_, ref=12, max=200, pri=6, lim=2), lufs=-15, pk=-2)
def _(i): s = [lambda: rec(655368, 1.4, 5.), lambda: rec(190505, 23., 27.), lambda: rec(844329, 4.6, 9.)][i](); s = speed(nrm(s), .78); return mix((s * dec(len(s), 5.5, .02), .7), (boom(1.6, 36, 2.2), .8, .05), (chunks(3.4, 26, (120, 1300), (.02, .1), 1.5), .7, .1), (dust(3., 1400, 400, 4200), .5, .15))
@sound('gate_stone', 2, dict(W_, ref=10, max=140, pri=7, lim=1), lufs=-16, pk=-2)
def _(i): n = N(3.); return mix((grind(3., (70, 700), 19, 3.5) * env(n, [(0, 0), (.06, 1), (.85, .9), (1, 0)]), .9), (rumble(3., 90, 10) * env(n, [(0, 0), (.1, 1), (.9, .8), (1, 0)]), .9), (lp(nrm(rec(846434, 1, 4)), 1500), .5), (boom(1.2, 38, 2), 1, 2.75), (dust(1.4, 1200, 600, 5000), .5, 2.7))
@sound('glyph', 2, dict(W_, ref=5, max=40, pri=5, lim=2), lufs=-22, pk=-5)
def _(i): return mix((nrm(bronze([392, 440][i], 2.6, 2.4, 2200, 0, .003)), .5), (nrm(bronze([587, 659][i], 2.4, 2., 2600, 0, .003)), .3, .1), (dust(.8, 500, 2000, 8000), .2))
TH = dict(bank='storm', ref=30, max=2500, rv=.06, gv=1.5, pri=8, lim=2, rvb=.5, occ=0, sp=1)
def peal(x, k=6000, tail=None): n = len(x); return lp(x, k) * env(n, [(0, 1), (.7, 1), (1, 0)])
@sound('thunder_near', 3, TH, lufs=-11, pk=-.8, dur=9, hit=False)
def _(i): # the crack, torn air, then the mountain
    s = [lambda: nrm(h(434359, 0, 1, 9., thr=.5, gap=5, hp_=80)), lambda: nrm(rec(161491, .55, 9.5)), lambda: nrm(rec(574412, 2.35, 11.))][i](); return mix((peal(s), .9), (arc(.18, 1400, 1200, 14000), .7, .003), (tick(.03, 700, 12000, .015), .9), (boom(2.6, 30, 3), .55, .02))
@sound('thunder_mid', 3, TH, lufs=-15, pk=-2, dur=9)
def _(i): s = [lambda: rec(576041, 1.6, 10.6), lambda: rec(574386, 7.6, 16.6), lambda: rec(161491, .5, 9.)][i](); return lp(nrm(s), [2600, 2200, 1200][i], 1) * env(len(s), [(0, 0), (.015, 1), (.7, 1), (1, 0)])
@sound('thunder_far', 3, TH, lufs=-20, pk=-4, dur=10)
def _(i): s = [lambda: rec(128497, 13, 24), lambda: rec(574385, 1.6, 11.6), lambda: rec(844680, 5, 15)][i](); return lp(nrm(s), 700, 1) * env(len(s), [(0, 0), (.15, 1), (.65, 1), (1, 0)])
@sound('chapter_boom', 1, dict(bank='core', sp=0, pri=10, lim=1, rvb=1., bus='ui'), lufs=-15, pk=-1.5)
def _(i): return mix((boom(4., 31, 2.4), 1), (nrm(bronze(73.4, 6., 5.5, 900, 0, .002)), .6), (nrm(rec('VCSL/Idiophones/Struck Idiophones/Gong 1/gong_f.wav', 0, 6)), .3) if os.path.exists(LIB + '/VCSL/Idiophones/Struck Idiophones/Gong 1/gong_f.wav') else (zeros(.1), 0), (dust(1.6, 700, 300, 2500), .3))
LIFE = dict(bank='world', ref=14, max=240, rv=.03, gv=3, pri=1, lim=2, rvb=.9, occ=0)
@sound('owl', 3, LIFE, lufs=-24, pk=-5)
def _(i): s = h(471507, i, 7, 1.5, thr=.3, gap=3, hp_=300, pre=.3, out=.3); return nrm(bp(denoise(s, k=2.4), 260, 1600))
@sound('koel', 3, LIFE, lufs=-23, pk=-5)
def _(i): # the bird that calls rain
    a = [1.9, 4.95, 6.9][i]; s = rec(460466, a, min(a + 1.25, 7.8)); return nrm(bp(denoise(s, k=2.2), 700, 5200))
@sound('peacock', 3, LIFE, lufs=-23, pk=-5)
def _(i): s = rec(688203, *[(.3, 1.05), (1.3, 2.05), (2.55, 3.35)][i]); return nrm(bp(s, 500, 7000))
@sound('kite', 2, LIFE, lufs=-26, pk=-6)
def _(i): # a kite, very high: a falling trembling whistle
    n = N([1.5, 1.2][i]); f = env(n, [(0, 2500), (.15, [3150, 2950][i]), (1, 2050)], True) * (1 + .035 * np.sin(2 * np.pi * np.cumsum(np.linspace(13, 19, n)) / SR) * env(n, [(0, 0), (.25, 1), (1, 1)])); return (osc(f) + .22 * osc(2 * f) + .1 * svf(noise(n, 0), f, 12)) * bump(n, .15, 1, 1.5)
@sound('leaf_rustle', 4, dict(LIFE, max=40, ref=4), lufs=-26, pk=-6)
def _(i): s = top(596460, 1.3, i, 6, hp_=500); return nrm(hp(s, 300)) * bump(len(s), .4, 1, 1.4)
@sound('gust', 4, dict(LIFE, max=90, ref=10, pri=2), lufs=-22, pk=-5)
def _(i): n = N(3.2); c = env(n, [(0, 220), (.45, [560, 700, 480, 820][i]), (1, 200)], True) * (1 + .12 * lfn(n, 4)); return (svf(noise(n, -2.5), c, 1.6) + .35 * svf(noise(n, -1), c * 2.1, 5)) * bump(n, .45, 1.3, 1.5) * 2.4
