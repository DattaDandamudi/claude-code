"""The weapons of the gods. Each has its own matter: Agni is breath and crackle, Varuna is weight and bubbles, Vayu is a voice in the wind, Rudra is the storm itself."""
from kit import *
A = dict(bank='core', ref=6, max=90, rv=.03, gv=1, pri=8, lim=2, rvb=.6)
def chant(f, dur, V, n_=3, air=.35): # a low hum on an open vowel under the breath: no words are spoken
    n = N(dur); return nrm(sum(throat(dur, f * (1 + .004 * (k - 1)) * (1 + .006 * lfn(n, 5)), V, .05, air, 9, .62, .006, .04, 2200) for k in range(n_)))
M = dict(bank='core', ref=3, max=30, rv=.01, gv=.5, pri=7, lim=1, rvb=.9)
@sound('mantra_agni', 1, M, lufs=-21, pk=-4)
def _(i): n = N(.9); return mix((chant(196, .9, [(320, 1900, 2700, 3700), (700, 1250, 2650, 3700)]) * bump(n, .6, 1.2, 1.2), .6), (crackle(.9, lambda t: 10 + 90 * t), .5), (whoosh(.9, 120, 600, 900, .8, .85), .5))
@sound('mantra_varuna', 1, M, lufs=-21, pk=-4)
def _(i): n = N(.9); return mix((chant(174.6, .9, [(650, 1100, 2600, 3600), (360, 760, 2500, 3600)]) * bump(n, .6, 1.2, 1.2), .6), *[(bub(lu(260, 900)), u(.1, .35), .85 * k / 16) for k in range(16)], (lp(noise(n, -3), 500) * bump(n, .9, 1.6, 1), .8))
def bub(f0, dur=.12): n = N(dur); return np.sin(2 * np.pi * np.cumsum(f0 * (1 + .8 * T(n) / dur)) / SR) * dec(n, dur * .6, .003)
@sound('mantra_vayu', 1, M, lufs=-21, pk=-4)
def _(i): n = N(.9); return mix((chant(220, .9, [(420, 1700, 2700, 3700), (330, 2100, 2900, 3800)], 3, .8) * bump(n, .6, 1.2, 1.2), .55), (svf(noise(n, -1.5), env(n, [(0, 400), (1, 1900)], True), 5) * bump(n, .85, 1.3, 1) * 3, .45))
@sound('mantra_rudra', 1, M, lufs=-19, pk=-3)
def _(i): n = N(1.2); return mix((chant(98, 1.2, [(520, 850, 2400, 3400), (700, 1150, 2500, 3500)], 4, .3) * bump(n, .7, 1.2, 1.2), .8), (rumble(1.2, 90) * bump(n, .9, 1.4, 1), .7), (crackle(1.2, lambda t: 4 + 60 * t, 2000, 12000), .4))

@sound('astra_agni', 2, A, lufs=-14, pk=-1.5)
def _(i): # a gate of fire thrown open: suck, body, tearing flame, embers
    s = [nrm(rec(761330, 26.6, 28.4)), nrm(rec(249809, 1.9, 3.3))][i]; n = N(1.9); tear = svf(noise(n, -1), env(n, [(0, 500), (.12, 1700), (1, 420)], True) * (1 + .25 * lfn(n, 40)), 1.1) * env(n, [(0, 0), (.05, 1), (.3, .55), (1, 0)]) * (1 + .6 * lfn(n, 32)) * 2.6
    return mix((boom(.9, 46, 2.4), .7, .02), (tear, .8), (lp(s, 4200), .55, .03), (rumble(1.9, 170, 14) * env(n, [(0, 0), (.06, 1), (1, 0)]), .9), (crackle(2.1, lambda t: 110 * (1 - t) + 4, 900, 8000), .7, .06))
@sound('astra_varuna', 2, A, lufs=-14, pk=-1.5)
def _(i): # a wall of river where there is none
    s = nrm(rec([676380, 469608][i], 0, 2.)); n = N(2.3); body = lp(noise(n, -3), 900) * env(n, [(0, 0), (.18, 1), (.45, .7), (1, 0)]) * 2.4; w = svf(noise(n, -1.5), env(n, [(0, 300), (.25, 1500), (1, 380)], True), .7) * env(n, [(0, 0), (.2, 1), (1, 0)]) * 2
    return mix((boom(1.1, 38, 2), .6, .05), (body, .8), (w, .7), (speed(s, .7), .7, .1), (hp(noise(n, -1), 3000) * env(n, [(0, 0), (.22, 1), (.5, .4), (1, 0)]), .35), *[(bub(lu(180, 1100), .14), u(.08, .3), u(.2, 2.1)) for _ in range(30)])
@sound('astra_vayu', 2, A, lufs=-15, pk=-1.5)
def _(i): # the gale drawn to her hand
    n = N(1.9); c = env(n, [(0, 320), (.3, [1100, 980][i]), (.55, 760), (1, 240)], True) * (1 + .08 * lfn(n, 8)); w = sum(svf(noise(n, -1.5), c * k, q) * g for k, q, g in ((1, 6, .9), (1.52, 9, .5), (.5, 1.4, 1.3), (2.7, 3, .3))); return mix((w * env(n, [(0, 0), (.22, 1), (.5, .8), (1, 0)]) * 2.2, .9), (rumble(1.9, 110, 9) * bump(n, .3, 1, 1.5), .8), (dust(1.6, 1600, 1200, 8000), .3, .2), (h(701647, 2 + i, 7, .5, thr=.45, gap=.5, hp_=100), .6, .2))
@sound('astra_vayu_launch', 2, A, lufs=-15, pk=-1.5)
def _(i): n = N(1.2); c = env(n, [(0, 260), (.25, 2300), (1, 500)], True); return mix((svf(noise(n, -1.5), c, 2.6) * env(n, [(0, 0), (.1, 1), (1, 0)]) * 3, .9), (boom(.6, 60, 1.9), .7), (dust(.9, 1900, 900, 7000), .5), (whoosh(.9, 200, 900, 2600, 1.2, .5), .6))
@sound('astra_wheel', 1, A, lufs=-17, pk=-2)
def _(i): n = N(1.4); ph = np.cumsum(np.linspace(6, 15, n)) / SR; return mix((svf(noise(n, -1), 700 + 500 * np.sin(2 * np.pi * ph), 2.) * (.35 + .65 * np.abs(np.sin(np.pi * ph))) * bump(n, .5, 1, 1.2) * 2.6, .9), (nrm(plate(330, 1.3, 1., 16, 1.3, 7000)), .2), (rumble(1.4, 140) * bump(n, .5), .6))
@sound('astra_agni_hit', 3, dict(A, pri=6, lim=3), lufs=-17, hit=True)
def _(i): n = N(.7); return mix((thud(.3, 78, 2, .18, 1.2), .9), (svf(noise(n, -1), env(n, [(0, 1900), (1, 380)], True), .9) * dec(n, .5, .002) * 2.4, .8), (crackle(.8, lambda t: 90 * (1 - t) + 3), .6, .01))
@sound('astra_varuna_hit', 3, dict(A, pri=6, lim=3), lufs=-17, hit=True)
def _(i): s = nrm(hp(h(861370, i + 2, 9, .7, a=12, thr=.25, gap=.5, hp_=200), 120)); return mix((thud(.3, 82, 1.8, .18, 1.4), .9), (s, .8), *[(bub(lu(300, 1500), .1), u(.1, .3), u(.03, .4)) for _ in range(10)])
@sound('astra_vayu_hit', 3, dict(A, pri=6, lim=3), lufs=-17, hit=True)
def _(i): n = N(.6); return mix((thud(.25, 100, 2, .14, 1.4), .9), (svf(noise(n, -1), env(n, [(0, 2600), (1, 500)], True), 2) * dec(n, .4, .002) * 2.6, .8), (dust(.5, 1300, 1200, 8000), .4, .01))
@sound('astra_deny', 1, dict(bank='core', bus='ui', sp=0, pri=7, lim=1, rvb=.3, cool=.15), lufs=-24, pk=-5)
def _(i): n = N(.3); return mix((thud(.2, 84, 1.1, .13, .6), .8), (breath(.28, (420, 1000, 2300), .15, .8, 1.5), .4), (thud(.16, 76, 1.1, .1, .5), .5, .12))
@sound('astra_ready', 1, dict(bank='core', bus='ui', sp=0, pri=5, lim=1, rvb=.6), lufs=-27, pk=-7)
def _(i): return mix((nrm(bronze(587.33, 1.6, 1.4, 3600, 0, .001)), .5), (nrm(bronze(880, 1.4, 1.1, 4200, 0, .001)), .25, .07))
@sound('ojas_full', 1, dict(bank='core', bus='ui', sp=0, pri=6, lim=1, rvb=.8), lufs=-22, pk=-4)
def _(i): return mix((nrm(bronze(146.83, 3., 2.6, 2200, 0, .001)), .6), (crackle(1.2, lambda t: 40 * (1 - t) + 2, 2500, 12000), .4), (boom(1.6, 40, 1.8), .5))
R_ = dict(bank='core', ref=8, max=140, rv=0, gv=0, pri=10, lim=1, rvb=.6)
@sound('rudra_start', 1, R_, lufs=-12, pk=-1)
def _(i): t_ = nrm(h(434359, 0, 1, 3.6, thr=.5, gap=5, hp_=80)); return mix((rev(whoosh(.35, 400, 5000, 900, 1.2, .08)), .5), (arc(.25, 1000), 1, .3), (boom(2.2, 32, 3.4), 1, .3), (t_, .8, .3), (arc(1.2, 240), .5, .36), (nrm(bronze(98, 4., 3.4, 1700, 0, .001)), .5, .3))
@sound('rudra_loop', 1, dict(R_, lim=1), lufs=-21, pk=-2, loop=6.)
def _(i): # rain of sparks round a body, a slow storm turning
    n = N(7.6); t = T(n); y = zeros(7.6); 
    for k in range(70): y = at(y, arc(u(.02, .12), 320), u(0, 7.4), lu(.08, .8))
    hum = sum(np.sin(2 * np.pi * f * t + m * np.sin(2 * np.pi * f * 2 * t)) * g for f, g, m in ((49, .6, .5), (98, .35, .8), (147, .2, 1.))) * (.7 + .3 * lfn(n, 3)); return y[:n] * .7 + hum * .28 + rumble(7.6, 130, 7) * .5 + svf(noise(n, -1.5), 620 * (1 + .4 * lfn(n, 1.2)), 1.5) * (.6 + .4 * lfn(n, 2)) * .5
@sound('rudra_end', 1, R_, lufs=-17, pk=-2)
def _(i): n = N(2.); return mix((sweepdown(1.6, 2600, 120, 1.1) * bump(N(1.6), .05, 1, 1.6), .8), (arc(.5, 200), .5), (boom(1.5, 36, 1.8), .6), (breath(1.3, (600, 1350, 2700), .3, 1, 1.6), .3, .6))
@sound('astra_fire', 1, dict(A, pri=3), lufs=-20, loop=4.)
def _(i): n = N(5.5); return svf(noise(n, -2), 420 * (1 + .5 * lfn(n, 12)), .8) * (.7 + .4 * lfn(n, 9)) * 2 + rumble(5.5, 150, 12) * .7 + crackle(5.5, 55, 900, 8000)[:n] * .8 if True else 0
