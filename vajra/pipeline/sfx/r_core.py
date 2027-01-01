"""Arani and her weapon: feet, cloth, breath, bone, bronze, lightning, water; the interface."""
from kit import *
STEP = dict(bank='core', hit=True, lufs=-20, ref=3, max=26, rv=.05, gv=2, pri=3, lim=5, cool=.04, rvb=.5)
foot = lambda f=105, k=1.: thud(.14, f * u(.93, 1.08), 1.6, u(.07, .1), .5) * k  # a bare heel
def toe(x, t=None, g=.45): return at(x, lp(nrm(x.copy()), 2500)[:N(.1)] * dec(N(.1), .08)[:len(x[:N(.1)])], t or u(.055, .085), g)  # she rolls off the ball of the foot

@sound('step_dust', 6, STEP)
def _(i): s = hp(h(560950, i, 9, .34, thr=.3, gap=.3, hp_=800), 500); return mix((foot(100), .85), (nrm(s), .5, .004), (dust(.3, 700, 1500, 7500), .5, .012), (bp(white(N(.05)), 300, 1400) * dec(N(.05), .035), .9), (dust(.16, 420, 1800, 6000), .35, u(.07, .1)))
@sound('step_stone', 6, STEP)
def _(i): s = h(740294, i, 6, .22, thr=.35, gap=.3, hp_=300); return mix((foot(125), .6), (bp(white(N(.05)), 450, 2600) * dec(N(.05), .026), 1.1), (nrm(hp(denoise(s), 250)), .55, .001), (tick(.02, 2500, 9000, .008), .25), (dust(.12, 260, 3000, 11000), .22, .02), (bp(white(N(.05)), 400, 1700) * dec(N(.05), .03), .5, u(.06, .09)))
@sound('step_wood', 6, STEP)
def _(i): s = h(403600, i, 10, .3, thr=.25, gap=.25, hp_=150); w = modes(np.r_[np.hanning(60), np.zeros(N(.25))], np.array([138, 212, 334, 517]) * u(.92, 1.1), [.16, .12, .08, .05], [.05, .04, .03, .02]); return mix((nrm(s), .8), (nrm(w), .35))
@sound('step_mud', 6, STEP)
def _(i):
    s = nrm(hp(h(573937, i, 9, .4, a=0, b=70, thr=.3, gap=.5, hp_=900), 350)); n = N(.16); f0 = lu(260, 420); blob = svf(noise(n, -1), env(n, [(0, f0), (.35, f0 * .7), (1, f0 * 2.6)], True), 7) * bump(n, .25, 1, 1.5) * 2.2  # the suck as the foot lets go
    return mix((foot(88), .8), (s, .55, .002), (nrm(blob), .32, u(.1, .14)), (bp(white(N(.07)), 200, 900) * dec(N(.07), .05), .9))
@sound('step_water', 6, STEP)
def _(i): s = nrm(hp(h(861370, i, 8, .5, a=0, b=12, thr=.22, gap=.7, hp_=500), 180)); return mix((s, .85), (foot(95), .4), *[(drop(lu(700, 2600)), u(.05, .16), u(.08, .36)) for _ in range(5)])
@sound('step_gravel', 6, STEP)
def _(i): s = nrm(hp(h(401345, i, 10, .36, thr=.35, gap=.45, hp_=600), 300)); return mix((foot(100), .55), (s, .75, .001), (chunks(.3, 60, (1200, 5200), (.005, .018), 4), .5, .01))
@sound('step_grass', 6, STEP)
def _(i): s = nrm(hp(h(560950, i + 3, 9, .3, thr=.3, gap=.3, hp_=800), 1200)); n = N(.3); stalk = sum(at(np.zeros(n), tick(.012, 2500, 9000, .006), u(0, .2), u(.1, .5))[:n] for _ in range(14)); return mix((foot(96), .8), (s, .35, .006), (stalk, .8, .004))
@sound('step_snow', 4, STEP)
def _(i): s = nrm(hp(h(773740, i, 8, .38, a=0, b=18, thr=.3, gap=.4, hp_=500), 200)); return mix((foot(85), .5), (s, .9, .002))
def drop(f0, dur=.09): n = N(dur); t = T(n); return np.sin(2 * np.pi * np.cumsum(f0 * (1 + 1.1 * t / dur)) / SR) * dec(n, dur * .55, .002) * .8  # a bubble closing: pitch rises

@sound('anklet', 8, bank='core', hit=True, lufs=-24, pk=-4, ref=2.5, max=18, rv=.03, gv=3, pri=2, lim=4, cool=.05, rvb=.6)
def _(i): # her signature: a silver payal, tiny bells in a loose chain. Recorded ghungroo softened, a few synthetic bells for identity
    s = nrm(hp(h(257914, i, 13, .42, thr=.3, gap=.6, hp_=1500), 1500)); y = zeros(.42)
    for k in range(rng.integers(5, 8)): f = rng.choice([4186, 4699, 5274, 5588, 6272]) * u(.992, 1.008); y = at(y, modes(np.r_[np.hanning(12), np.zeros(N(.3))], [f, f * 1.505, f * 2.31], [u(.12, .26), .09, .05], [.2, .08, .05]), 0 if k == 0 else abs(rng.normal(0, .04)), 1. if k == 0 else u(.2, .8))
    return mix((lp(s, 9500), .4), (nrm(y), .55)) * .8
@sound('foley_cloth', 6, bank='core', lufs=-26, pk=-6, ref=2, max=14, rv=.1, gv=2.5, pri=2, lim=3, cool=.07)
def _(i): a = [1.6, 3.2, 4.6, 6.9, 8.1, 9.4][i]; s = rec(850705, a, a + .5); n = len(s); return hp(s, 250) * bump(n, .3, 1.3, 1.8)
@sound('cloth_flap', 4, bank='core', lufs=-23, pk=-4, ref=2.5, max=18, rv=.08, gv=2, pri=2, lim=3, cool=.1)
def _(i): s = h(701647, i, 7, .42, thr=.45, gap=.5, hp_=100); return hp(s, 90) * bump(len(s), .18, 1, 1.7)
@sound('leather', 4, bank='core', lufs=-26, pk=-6, ref=2, max=12, rv=.08, gv=2, pri=1, lim=2, cool=.15)
def _(i): s = h(770050, i, 9, .38, thr=.3, gap=.6, hp_=300); return hp(s, 200) * bump(len(s), .2, 1, 1.6)
@sound('foley_bangle', 4, bank='core', hit=True, lufs=-26, pk=-6, ref=2, max=12, rv=.04, gv=2, pri=2, lim=2)
def _(i): return sum(at(zeros(.5), modes(np.r_[np.hanning(10), np.zeros(N(.35))], np.array([2310, 3925, 5810, 7740]) * k, [.3, .2, .14, .09], [.3, .25, .15, .1]), t, g) for k, t, g in zip(rng.uniform(.95, 1.08, 3), (0, u(.03, .06), u(.08, .13)), (1, .6, .35)))
@sound('foley_breath', 6, bank='core', lufs=-27, pk=-8, ref=2, max=10, rv=.04, gv=2, pri=2, lim=1, cool=.35)
def _(i): # short working breaths of a woman, no voice
    d = [.26, .3, .22, .34, .28, .24][i]; f = [(720, 1750, 2900), (650, 1900, 3000), (800, 1650, 2800), (560, 2000, 3100), (700, 1800, 3050), (850, 1550, 2750)][i]; return breath(d, f, .22, 1.2, 1.7, 3.4, .2)
@sound('breath_hurt', 6, bank='core', lufs=-20, pk=-3, ref=3, max=20, rv=.03, gv=1.5, pri=6, lim=1, cool=.25, rvb=.5)
def _(i): # a struck breath, caught in the throat: never a scream
    s = [lambda: rec(507730), lambda: speed(rec(507730, .03), .93), lambda: speed(rec(796094, .0, .42), 1.07), lambda: speed(rec(796094, .04, .36), .96), lambda: speed(rec(507730, .02), .87), lambda: speed(rec(507730, .08), 1.06)][i](); s = lp(nrm(hp(s, 160)), 6500); n = len(s); return mix((s * env(n, [(0, 0), (.06, 1), (.5, .8), (1, 0)]), .75), (breath(.34, (700, 1600, 2800), .2, .8, 1.5), .35, .05))
@sound('breath_effort', 4, bank='core', lufs=-25, pk=-6, ref=2.5, max=14, rv=.04, gv=2, pri=4, lim=1, cool=.3, rvb=.4)
def _(i): s = nrm(hp(h(535243, i, 7, .34, thr=.3, gap=.5, hp_=400, pre=.04), 350)) if i < 2 else nrm(hp(top(572452, .4, i, 6, hp_=400), 300)); return lp(s, 7500) * env(len(s), [(0, 0), (.1, 1), (.5, .6), (1, 0)])
@sound('breath_out', 2, bank='core', lufs=-26, pk=-7, ref=2.5, max=14, rv=.03, gv=1, pri=4, lim=1, cool=.6, rvb=.4)
def _(i): return lp(nrm(hp(rec(663651, [.95, .25][i], [2., .85][i]), 250)), 7000) * bump(N([1.05, .6][i]), .25, 1, 1.6)[:N([1.05, .6][i])]
@sound('breath_die', 2, bank='core', lufs=-22, pk=-4, ref=3, max=20, pri=8, lim=1, rvb=.7)
def _(i): n = N(.8); f = env(n, [(0, 250), (.15, 275), (1, 150)], True) * (1 + .03 * lfn(n, 9)); v = throat(.8, f, [(720, 1300, 2750, 3850), (480, 1050, 2600, 3800)], .2, .8, 8, .75, .03, .2, 2200) * env(n, [(0, 0), (.05, 1), (.4, .5), (1, 0)]); return mix((nrm(v), .6), (breath(1.5, (600, 1350, 2700), .25, 1, 1.6), .7, .12))
@sound('jump', 3, bank='core', lufs=-23, pk=-4, ref=3, max=18, rv=.05, gv=1.5, pri=3, lim=1, rvb=.5)
def _(i): return mix((foot(110), .7), (whoosh(.26, 250, 700, 420, .8, .4), .3, .02), (h(701647, i, 7, .3, thr=.45, gap=.5, hp_=100), .5, .03), (dust(.16, 500), .25))
@sound('land_soft', 4, bank='core', hit=True, lufs=-20, ref=3, max=26, rv=.05, gv=1.5, pri=4, lim=2, rvb=.5)
def _(i): return mix((thud(.2, 88, 1.8, .13, .6), 1), (foot(120), .6, u(.012, .03)), (dust(.35, 900, 1200, 7000), .5, .01), (nrm(h(770050, i, 9, .3, thr=.3, gap=.6, hp_=300)), .25, .02))
@sound('land_heavy', 3, bank='core', hit=True, lufs=-17, ref=4, max=35, rv=.05, gv=1, pri=5, lim=1, rvb=.7)
def _(i): return mix((thud(.34, 62, 2., .24, .8), 1.1), (thud(.2, 105, 1.6, .1, .7), .7, .02), (chunks(.5, 40, (700, 3500)), .4, .02), (dust(.6, 1400, 900, 6500), .7, .01), (nrm(h(770050, i + 3, 9, .35, thr=.3, gap=.6, hp_=300)), .3, .03))
@sound('dodge', 4, bank='core', lufs=-21, pk=-3, ref=3, max=22, rv=.06, gv=1.5, pri=5, lim=2, cool=.08, rvb=.4)
def _(i): return mix((whoosh(.34, 220, [900, 1050, 800, 980][i], 300, 1., .36, 1.6, 2.2), .9), (h(701647, i, 7, .4, thr=.45, gap=.5, hp_=100) * 1, .8, .01), (dust(.3, 1100, 900, 6000), .45, .05), (foot(105), .5))
@sound('roll', 3, bank='core', lufs=-20, pk=-3, ref=3, max=24, rv=.05, gv=1.5, pri=5, lim=1, rvb=.5)
def _(i): y = mix((whoosh(.5, 180, 620, 250, .9, .3), .5), (thud(.2, 80, 1.6, .14, .8), .8, .12), (thud(.2, 95, 1.5, .11, .8), .55, .25), (thud(.16, 110, 1.5, .09, .8), .5, .42), (dust(.55, 1100, 800, 6000), .6, .12)); return mix((y, 1), *[(nrm(h(770050, i + k, 9, .36, thr=.3, gap=.6, hp_=300)), .3, .1 + k * .13) for k in range(3)])
@sound('body_fall', 3, bank='core', hit=True, lufs=-18, ref=4, max=30, rv=.05, gv=1.5, pri=5, lim=2, rvb=.6)
def _(i): return mix((thud(.3, 66, 1.9, .2, .9), 1), (thud(.2, 92, 1.5, .12, .9), .6, u(.07, .1)), (thud(.16, 120, 1.4, .08, .9), .35, u(.16, .22)), (dust(.6, 1100, 800, 6000), .6, .01), (nrm(h(770050, i + 5, 9, .36, thr=.3, gap=.6, hp_=300)), .35, .02))
@sound('knee_fall', 3, bank='core', hit=True, lufs=-20, ref=3.5, max=24, rv=.06, gv=1.5, pri=4, lim=2, rvb=.6)
def _(i): return mix((thud(.2, 100, 1.7, .11, .8), 1), (dust(.3, 700, 1000, 6500), .5, .01), (bone(700, .1), .15))

# ---- the weapon
W = dict(bank='core', ref=4, max=45, rv=.05, gv=1.2, pri=7, rvb=.55)
@sound('swing_light', 6, {**W, 'max': 26}, lufs=-21, pk=-3, lim=3, cool=.05)
def _(i): s = nrm(h(728719 if i < 3 else 728718, i, 7, .3, thr=.3, gap=.4, hp_=200, pre=.09)); d = [.24, .27, .22, .26, .25, .23][i]; return mix((hp(s, 120), .75), (whoosh(d, 500, [1900, 1600, 2200, 1750, 2050, 1500][i], 700, 1.5, .45), .5, .01), (whoosh(d * .8, 2600, 5200, 3000, 2.5, .45), .14, .02))
@sound('swing_heavy', 4, {**W, 'max': 32}, lufs=-19, pk=-2, lim=2, cool=.08)
def _(i): s = nrm(speed(h(728718, i, 7, .34, thr=.3, gap=.4, hp_=200, pre=.1), .72)); return mix((hp(s, 60), .8), (whoosh(.46, 180, [760, 660, 860, 700][i], 240, 1.1, .48, 2.4, 2.2), .8), (whoosh(.34, 900, 2400, 1100, 1.8, .5), .2, .05), (sub(.3, 90, 52, .22, .08) * bump(N(.3), .4, 1, 1), .35, .1))
@sound('vajra_throw', 3, W, lufs=-17, lim=2)
def _(i): s = nrm(h(463763, i * 3 + 2, 12, .55, thr=.25, gap=.4, hp_=200, pre=.2)); return mix((s, .6), (whoosh(.42, 320, [1500, 1350, 1700][i], 520, 1.2, .22, 1, 2.4), .8), (wire(.5, [196, 207, 185][i]), .22, .02), (thud(.12, 120, 1.6, .08), .3, .02))
def wire(dur, f, bright=.55): # the copper binding sings when the haft whips
    n = N(dur); e = np.zeros(n); e[:90] = rng.standard_normal(90) * np.hanning(90); return nrm(bp(string(e, f, .9955, bright), 300, 7000)) * dec(n, dur * 1.5, .004)
def spin(dur, rate, f0, form): # one turn of the two prongs is two cuts of the air
    n = N(dur); t = T(n); ph = rate * t; am = .22 + .78 * np.abs(np.sin(np.pi * ph)) ** 2.4; f = f0 * (1 + .34 * np.sin(2 * np.pi * ph + .6)); x = svf(noise(n, -1.5), f, 2.2) + .6 * svf(noise(n, -1), f * 2.6, 3) + .55 * svf(noise(n, -3), f * .42, 1.3); y = x * am * 2
    if form: y += .12 * lp(osc(np.full(n, 98.) * (1 + .012 * np.sin(2 * np.pi * rate * t)), 'saw'), 1400) * (.5 + .5 * am)
    return y
@sound('vajra_fly', 1, {**W, 'max': 60}, lufs=-19, loop=1.5, lim=2, dop=1)
def _(i): return spin(1.9, 8, 620, 0)
@sound('vajra_hum', 1, {**W, 'max': 60}, lufs=-20, loop=1.5, lim=2, dop=1)
def _(i): # after the reforge: gold and storm, a fifth in the air with arcs crawling over it
    n = N(2.); t = T(n); a = sum(np.sin(2 * np.pi * f * t + 1.5 * np.sin(2 * np.pi * m * t)) * g for f, g, m in ((98, .5, 4), (147, .35, 6), (196, .3, 8), (294, .16, 10), (588, .1, 14))); cr = zeros(2.); 
    for k in range(26): cr = at(cr, arc(u(.02, .07), 400), u(0, 1.9), u(.1, .6))
    return spin(2., 8, 760, 1) * .8 + a * .22 * (.7 + .3 * np.sin(2 * np.pi * 8 * t)) + cr[:n] * .5
@sound('vajra_recall', 3, W, lufs=-19, lim=1)
def _(i): # it answers: air drawn in towards the palm, rising
    d = .55; n = N(d); x = whoosh(d, 260, [1700, 1500, 1900][i], 2100, 1.6, .86, 2.2, 1); return mix((x, .8), (rev(nrm(h(463763, i * 2, 12, .5, thr=.25, gap=.4, hp_=200, pre=.1))), .4, .03), (rev(wire(.5, [294, 311, 277][i])), .22, .03))
@sound('vajra_catch', 4, W, hit=True, lufs=-16, lim=2, gv=.8)
def _(i): # leather, palm and haft: a short fat thunk with the wire answering
    return mix((thud(.16, [118, 108, 126, 112][i], 1.9, .09, .9), 1), (bp(white(N(.06)), 350, 2300) * dec(N(.06), .03), 1.5), (bone([610, 660, 580, 640][i], .12, .05), .55), (tick(.012, 2500, 9000, .006), .4), (wire(.32, [233, 220, 247, 208][i], .5), .16, .004), (nrm(h(770050, i, 9, .2, thr=.3, gap=.6, hp_=300)), .22, .01))
@sound('vajra_perfect', 2, W, hit=True, lufs=-16, lim=1, rv=.01)
def _(i): # the same hand, but the weapon rings: a small bronze fifth and a held breath of light
    a = bronze(587.33 * [1, 1.122][i], 2.2, 2.1, 7000, 0, .0008); return mix((thud(.18, 98, 2.1, .12, .9), 1), (bone(640, .1, .05), .5), (nrm(a), .5), (nrm(bronze(880 * [1, 1.122][i], 2., 1.5, 8000)), .18, .012), (rev(whoosh(.3, 900, 4500, 1200, 2, .2)), .2, .02))
@sound('vajra_stick', 4, W, hit=True, lufs=-16, lim=2)
def _(i): s = nrm(h(560966, i, 9, .3, thr=.25, gap=.4, hp_=200)); return mix((nrm(hp(s, 90)), .9), (bone([820, 760, 880, 700][i], .14, .06), .6), (thud(.16, 120, 1.7, .08), .6), (chunks(.5, 60, (900, 4200), (.006, .03), 4), .35, .015), (wob([148, 139, 160, 152][i]), .3, .01), (dust(.3, 600, 1500, 8000), .25, .01))
def wob(f, dur=.7): n = N(dur); t = T(n); return (np.sin(2 * np.pi * f * t) + .5 * np.sin(2 * np.pi * f * 2.76 * t) + .3 * np.sin(2 * np.pi * f * 5.4 * t)) * (.6 + .4 * np.cos(2 * np.pi * 17 * t)) * dec(n, dur * .8, .002) * .5 # the haft quivers
@sound('vajra_stick_wood', 3, W, hit=True, lufs=-17, lim=2)
def _(i): s = nrm(h(628398, i, 10, .3, thr=.4, gap=.8, hp_=200)); return mix((modes(np.r_[np.hanning(50), np.zeros(N(.3))], np.array([176, 291, 438, 690, 1120]) * u(.95, 1.06), [.14, .11, .08, .05, .03], [.1, .08, .06, .05, .03]), 1), (s, .5), (thud(.14, 130, 1.5, .07), .6), (wob(151 * u(.95, 1.05)), .35, .012))
@sound('vajra_stick_flesh', 3, W, hit=True, lufs=-16, lim=2)
def _(i): s = nrm(h(399080, i, 4, .4, thr=.3, gap=1.2, hp_=300)); return mix((thud(.2, 92, 1.9, .12, 1), 1), (lp(s, 5200), .6, .002), (bone(560, .1, .04), .4), (dust(.3, 900, 900, 6000), .5, .01), (wob(140), .18, .02))
@sound('vajra_tear', 3, W, lufs=-19, lim=1)
def _(i): # wrenched out: grit, a shudder, a pop
    s = rec(846434, 2 + i * 1.7, 2.45 + i * 1.7); g = speed(s, 1.6); n = min(len(g), N(.26)); g = nrm(hp(g[:n], 300)) * bump(n, .8, 1, 1) * (1 + .6 * np.sin(2 * np.pi * 14 * T(n))); return mix((g, .7), (chunks(.35, 70, (900, 4500), (.005, .02), 2), .5, .18), (bone(740, .1, .04), .5, .24), (dust(.3, 900), .4, .22))
@sound('vajra_ring', 3, W, hit=True, lufs=-17, lim=2)
def _(i): s = nrm(h(588278, i, 7, .7, thr=.2, gap=1.2, hp_=400)); return mix((s, .5), (nrm(plate([410, 460, 375][i], .9, .6, 18, 1.28)), .5), (bone(880, .1), .4), (tick(.01, 3000, 12000, .006), .3))
@sound('vajra_reforged', 1, {**W, 'max': 200}, lufs=-14, pri=10, lim=1, sp=0, dur=7)
def _(i): # bone becomes gold: a bronze chord struck under a close bolt, held by a bowl
    b = mix((bronze(98, 6.5, 6, 1800, 0, .001), 1), (bronze(147, 6, 5, 2400, 0, .001), .6, .05), (bronze(294, 5, 3.4, 4200, 0, .0008), .4, .09), (bronze(588, 4, 2.2, 6000, 0, .0008), .25, .13)); t_ = nrm(rec(574412, 0, 5)); return mix((nrm(b), .7), (boom(3.5, 30), .8), (hp(t_, 60) * dec(len(t_), 3.4), .55), (arc(.9, 500), .3, .02), (rev(whoosh(.5, 500, 5000, 700, 1.4, .1)), .0))

# ---- what it strikes
IM = dict(bank='core', hit=True, ref=4, max=45, rv=.07, gv=1.5, pri=6, cool=.03, rvb=.55)
@sound('hit_bone', 5, IM, lufs=-17, lim=3)
def _(i): s = nrm(hp(h([403646, 269025, 269024][i % 3], i // 3, 2, .22, thr=.35, gap=.1, hp_=300), 300)); return mix((bone([760, 690, 830, 720, 900][i], .15, .05), 1), (thud(.14, 135, 1.8, .07, .7), .9), (tick(.014, 2000, 9000, .008), .7), (s, .3, .003))
@sound('hit_clay', 6, IM, lufs=-16, lim=4)
def _(i): # a fired-clay body cracks: dull hollow pot, shards, dust
    src = [(675897, 6), (399080, 4), (186363, 4)][i % 3]; s = nrm(h(src[0], i, src[1], .55, thr=.25, gap=.9, hp_=300)); s = speed(s, u(.78, .92)); return mix((thud(.2, [108, 96, 120, 102, 112, 92][i], 2., .11, 1), 1), (lp(s, 7500) * dec(len(s), .5), .75, .002), (modes(np.r_[np.hanning(40), np.zeros(N(.14))], np.array([310, 505, 742, 1180]) * u(.9, 1.12), [.07, .06, .05, .03], [.08, .07, .05, .03]), .8), (dust(.4, 1200, 900, 6500), .5, .012))
@sound('hit_stone', 5, IM, lufs=-16, lim=3)
def _(i): s = nrm(h(560966, i + 2, 9, .3, thr=.25, gap=.4, hp_=200)); q = nrm(h(858891, i, 12, .2, thr=.3, gap=.5, hp_=800)); return mix((s, .9), (hp(q, 500), .5), (thud(.16, 105, 1.7, .08, .8), .7), (chunks(.55, 70, (800, 4800), (.005, .025), 3.5), .45, .01), (dust(.3, 700), .3, .01))
@sound('hit_bronze', 5, IM, lufs=-16, lim=3)
def _(i): # hollow plate armour: clang, a low throat of metal, rattle
    s = nrm(h(876237, i, 8, .6, thr=.3, gap=.5, hp_=200)); return mix((nrm(plate([196, 220, 175, 208, 185][i], 1.1, .8, 24, 1.3, 6000)), .7), (s, .5), (bronze([147, 131, 165, 139, 156][i], .9, .5, 2500, .01), .35), (tick(.01, 2500, 12000, .006), .5), (thud(.14, 110, 1.6, .07), .6))
@sound('hit_scale', 5, IM, lufs=-16, lim=3)
def _(i): # dry horn plates over muscle
    y = zeros(.5); 
    for k in range(7): y = at(y, modes(np.r_[np.hanning(18), np.zeros(N(.08))], np.array([980, 1630, 2650, 4100]) * u(.8, 1.25), [.035, .03, .02, .012], [.3, .25, .18, .1]), k * u(.008, .03), .8 ** k)
    s = nrm(h(594382, i, 4, .25, thr=.3, gap=.6, hp_=400)); return mix((thud(.24, [72, 66, 78, 70, 62][i], 2., .15, 1.2), 1), (nrm(y), .6), (hp(s, 500), .35), (dust(.35, 900, 1500, 8000), .35, .02))
@sound('hit_wood', 3, IM, lufs=-17, lim=2)
def _(i): s = nrm(h(628398, i + 4, 10, .3, thr=.4, gap=.8, hp_=200)); return mix((modes(np.r_[np.hanning(40), np.zeros(N(.25))], np.array([210, 348, 560, 905]) * u(.93, 1.08), [.12, .09, .06, .04], [.1, .08, .06, .04]), 1), (s, .5), (tick(), .3))
@sound('hit_body', 4, IM, lufs=-18, lim=2)
def _(i): return mix((thud(.16, [92, 84, 100, 88][i], 1.8, .1, 1.2), 1), (bp(white(N(.06)), 250, 1500) * dec(N(.06), .035), 1.2), (nrm(h(770050, i + 2, 9, .22, thr=.3, gap=.6, hp_=300)), .35, .004), (tick(.01, 1500, 5000, .007), .3))
@sound('hit_heavy', 4, {**IM, 'max': 70}, lufs=-14, lim=2)
def _(i): return mix((boom(.7, [52, 47, 57, 50][i], 2.8), 1), (thud(.25, 90, 2, .14, 1.2), .8), (drive(bp(white(N(.12)), 120, 1800) * dec(N(.12), .07), 2), .7), (chunks(.6, 30, (400, 2200), (.01, .05), 3), .35, .02))
@sound('hit_thunder', 4, {**IM, 'max': 90}, lufs=-14, lim=3)
def _(i): # the reforged blow: a snapped arc, body, and a thunder tail cut short
    t_ = nrm(h(434359, 0, 1, .9, thr=.5, gap=5, hp_=80) if i % 2 else rec(576041, .0, 1.2)); return mix((arc(.16, 900), 1), (tick(.02, 900, 14000, .01), 1), (boom(.9, [44, 50, 40, 47][i], 3.2), .9), (hp(lp(t_, 6000), 70) * dec(len(t_), .8), .5, .01), (arc(.4, 130), .3, .08))
@sound('elec_arc', 6, IM, lufs=-20, lim=4)
def _(i): s = nrm(h([415962, 675760, 871766][i % 3], i // 3, 3, .35, thr=.3, gap=.5, hp_=500)); return mix((arc([.14, .22, .1, .28, .18, .12][i], 520, 800), .9), (hp(s, 400) * dec(len(s), .3), .45))
@sound('debris_small', 4, {**IM, 'hit': False}, lufs=-23, lim=3)
def _(i): s = rec(738786, [4, 17, 33, 51][i], [4.9, 17.9, 33.9, 51.9][i]); return mix((nrm(hp(s, 300)) * dec(len(s), 1.1, .01), .7), (chunks(.8, 34, (900, 4600), (.006, .03), 2.5), .5), (dust(.7, 500), .2))
@sound('debris_large', 3, {**IM, 'hit': False, 'max': 70}, lufs=-18, lim=2)
def _(i): a = [(655368, 1.6), (190505, 18.2), (381645, 20.2)][i]; s = nrm(rec(a[0], a[1], a[1] + 2.)); return mix((s * dec(len(s), 2.6, .01), .8), (chunks(1.8, 24, (250, 1800), (.015, .07), 1.8), .5), (dust(1.5, 900, 700, 5000), .4))
@sound('parry', 3, {**IM, 'max': 60}, lufs=-14, lim=1, rv=.02, pri=9)
def _(i): # clear, high, unmistakable: bone wrapped in copper turns a blade
    s = nrm(h(588278, i + 3, 7, 1., thr=.2, gap=1.2, hp_=400)); return mix((s, .5), (nrm(bronze([1174.7, 1318.5, 1046.5][i], 2.2, 2.1, 12000, 0, .0006)), .5), (nrm(plate([690, 740, 640][i], 1., .6, 16, 1.25, 12000, .0003)), .4), (tick(.012, 3000, 15000, .006), .8), (thud(.18, 90, 2.2, .1, 1), .7), (whoosh(.4, 3000, 7000, 1500, 1.6, .1, .6, 2.5), .18, .01))
@sound('guard', 4, IM, lufs=-17, lim=2)
def _(i): s = nrm(h(876237, i + 3, 8, .3, thr=.3, gap=.5, hp_=200)); return mix((bone([520, 560, 480, 600][i], .14, .06), 1), (thud(.18, 100, 1.9, .1, 1), 1), (lp(s, 4500) * dec(len(s), .22), .4), (wire(.3, 185 * u(.95, 1.06)), .2, .004))
@sound('guard_up', 2, {**W, 'max': 14, 'pri': 3}, lufs=-26, pk=-6, lim=1)
def _(i): return mix((nrm(h(770050, i + 1, 9, .25, thr=.3, gap=.6, hp_=300)), .6), (bone(600, .08, .03), .3, .05), (whoosh(.16, 500, 1100, 700), .25))

# ---- water
WT = dict(bank='core', ref=5, max=55, rv=.07, gv=1.5, pri=5, rvb=.6)
@sound('water_splash', 4, WT, hit=True, lufs=-18, lim=2)
def _(i): s = nrm(h(861370, i, 9, 1., a=12, b=None, thr=.25, gap=.5, hp_=200)); return mix((s * dec(len(s), 1.1), .9), (thud(.2, 120, 1.5, .1, 1), .4), *[(drop(lu(500, 2200), .11), u(.05, .2), u(.15, .8)) for _ in range(9)])
@sound('water_splash_big', 2, {**WT, 'max': 90}, hit=True, lufs=-15, lim=1)
def _(i): s = nrm(rec([676380, 469608][i])); s = s[max(0, np.argmax(np.abs(s) > .15) - 60):]; l = speed(s, .62); return mix((s, .6), (l, .8), (boom(.8, 46, 2.4), .6), (hp(noise(N(1.8), -2), 900) * env(N(1.8), [(0, 0), (.06, 1), (.25, .4), (1, 0)]), .5, .05), *[(drop(lu(300, 1500), .14), u(.05, .22), u(.3, 1.6)) for _ in range(16)])

# ---- the world she can touch
@sound('diya_light', 3, bank='core', lufs=-22, pk=-4, ref=3, max=22, rv=.04, gv=1, pri=6, lim=3, rvb=.8)
def _(i): # a wick takes: a soft catch of flame, and a small bell far inside it
    s = rec(734665, [.4, 50.9, 1.0][i], [1.3, 51.8, 1.9][i]); n = N(.7); f = svf(noise(n, -2.5), env(n, [(0, 240), (.2, 900), (1, 320)], True), .9) * env(n, [(0, 0), (.12, 1), (.4, .5), (1, 0)]) * 2; return mix((f, .8), (grains(.8, 22, lambda t: tick(.008, 1500, 8000, .004) * lu(.1, .8)), .3, .05), (nrm(bronze([1318.5, 1567.98, 1760][i], 1.8, 1.1, 6000, 0, .0008)), .13, .1))
@sound('fire_ignite', 3, bank='core', lufs=-17, ref=5, max=45, rv=.06, gv=1.5, pri=5, lim=2, rvb=.6)
def _(i): s = nrm(rec(761330, [7.6, 11.9, 17.6][i], [8.9, 13.2, 18.9][i])) if i < 3 else 0; w = whoosh(.9, 90, 420, 160, .7, .22, 1, 1.8, .5); return mix((s * bump(len(s), .35, 1, 1.4), .7), (w, .9), (grains(.9, 60, lambda t: tick(.01, 1200, 7000, .005) * lu(.1, 1)), .3, .1))
@sound('sizzle', 3, bank='core', lufs=-24, pk=-5, ref=3, max=20, rv=.08, gv=2, pri=2, lim=2, cool=.12)
def _(i): n = N(.5); return grains(.5, 420, lambda t: tick(.006, 2500, 12000, .003) * lu(.06, 1))[:n] * bump(n, .15, 1, 1.4) + .35 * hp(white(n), 5000) * bump(n, .15, 1, 1.6)
@sound('steam', 3, bank='core', lufs=-20, ref=4, max=35, rv=.07, gv=1.5, pri=4, lim=2, rvb=.4)
def _(i): n = N(1.3); s = rec(398077, .2, 1.5); return mix((nrm(hp(s, 500)[:n]) * bump(n, .12, .8, 1.7)[:len(s)], .6), (svf(white(n), env(n, [(0, 7000), (1, 2600)], True), .7) * bump(n, .08, .7, 1.8) * 2, .6))

# ---- interface: palm leaf, reed pen, small temple metal. Quiet, no synth blips
UI = dict(bank='core', lo=90, bus='ui', sp=0, rv=0, gv=0, pri=9, lim=2, rvb=0)
leaf = lambda d=.16, f=2600, p=.35: svf(noise(N(d), 0), env(N(d), [(0, f * .7), (p, f * 1.3), (1, f * .8)], True), 1.1) * bump(N(d), p, 1.6, 2.2) * (1 + .5 * lfn(N(d), 70)) * 2
@sound('ui_hover', 3, {**UI, 'rv': .02}, lufs=-34, pk=-12, cool=.03)
def _(i): return mix((leaf(.09, [2900, 3200, 2650][i], .3), .7), (tick(.006, 2500, 7000, .004), .2, .012))
@sound('ui_tick', 2, UI, lufs=-32, pk=-10, cool=.03)
def _(i): return mix((bone([1750, 1950][i], .05, .014), .7), (leaf(.05, 3600), .2))
@sound('ui_confirm', 1, UI, lufs=-25, pk=-6)
def _(i): return mix((bone(980, .07, .025), .5), (nrm(bronze(783.99, 2., 1.5, 5000, 0, .0006)), .42, .004), (nrm(bronze(1174.66, 1.3, .7, 6000, 0, .0006)), .2, .055), (leaf(.14), .12))
@sound('ui_back', 1, UI, lufs=-28, pk=-8)
def _(i): return mix((leaf(.17, 2100, .6), .5), (bone(640, .08, .03), .4, .05), (nrm(bronze(523.25, .9, .5, 3500, 0, .0006)), .2, .05))
@sound('ui_open', 1, UI, lufs=-27, pk=-7)
def _(i): return mix((leaf(.28, 1900, .5), .6), (leaf(.2, 3000, .4), .4, .09), (nrm(bronze(392, 2., 1.3, 3000, 0, .0006)), .28, .1))
@sound('ui_close', 1, UI, lufs=-29, pk=-8)
def _(i): return mix((leaf(.22, 2500, .3), .6), (bone(520, .08, .03), .3, .13))
@sound('ui_page', 2, UI, lufs=-28, pk=-7)
def _(i): s = rec([615337, 757221][i]); return hp(nrm(s), 200)
@sound('ui_objective', 1, UI, lufs=-24, pk=-6)
def _(i): return mix((nrm(bronze(293.66, 3., 2.2, 2600, 0, .0008)), .5), (nrm(bronze(440, 2.6, 1.7, 3400, 0, .0008)), .32, .16), (leaf(.3, 1800), .12))
@sound('ui_deny', 1, UI, lufs=-26, pk=-7)
def _(i): return mix((thud(.14, 130, 1.2, .09, .5), .7), (bone(330, .12, .05), .6), (thud(.12, 116, 1.2, .08, .5), .5, .09))
@sound('checkpoint', 1, UI, lufs=-20, pk=-4)
def _(i): # a lamp kept for her: flame, then two bells a fifth apart
    return mix((nrm(bronze(293.66, 4.5, 3.6, 2800, 0, .0009)), .5, .08), (nrm(bronze(440, 4., 3., 3600, 0, .0009)), .36, .34), (nrm(bronze(880, 3., 1.8, 5000, 0, .0007)), .12, .36), (whoosh(.7, 180, 700, 260, .8, .3), .35))
@sound('astra_unlock', 1, UI, lufs=-18, pk=-3, dur=5)
def _(i): return mix((rev(whoosh(.9, 300, 2600, 200, 1.1, .1)), .4), (boom(2.2, 42, 2.2), .6, .85), *[(nrm(bronze(f, 4.2, 3, 3600, 0, .0009)), g, .86 + k * .13) for k, (f, g) in enumerate(((146.83, .5), (220, .4), (293.66, .34), (440, .24)))])
@sound('heal', 1, bank='core', lufs=-23, pk=-5, sp=0, pri=6, lim=1, cool=1.)
def _(i): n = N(1.5); return mix((svf(noise(n, -2), env(n, [(0, 300), (.5, 1500), (1, 700)], True), 1.2) * bump(n, .4, 1.4, 1.5) * 1.6, .4), *[(nrm(bronze(f, 1.8, 1.2, 4000, 0, .0008)), .22, .1 + .12 * k) for k, f in enumerate((440, 587.33, 880))])
@sound('heartbeat', 1, bank='core', lufs=-22, pk=-5, sp=0, pri=6, lim=1, hit=True)
def _(i): return mix((lp(thud(.22, 52, 1.7, .15, .6), 190), 1), (lp(thud(.2, 46, 1.6, .13, .5), 170), .7, .2))
