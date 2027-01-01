"""Those she fights. Husks: sun-dried clay and bone, the left leg does not answer, every joint sticks and lets go. Brutes: mass first, then the arms that chase it. Yantra: stone on gears."""
from reg import *
from capture import *
from clips_move import run, loopclip, stretch, level
HF = dict(L=(.2, -.15, 30), R=(-.17, .17, -12))
HB = dict(hip=(-.03, -.1, .02), hr=(10, 12, 3), ch=(-4, 36, 9), hd=(8, 12, 20), R=('c', .1, -.52, .12), Re=(.5, -.1, -.85), Rh=(-.15, -.72, .68), L=('c', .12, -.43, .2), Le=(.7, .1, -.7), Lw=(34, -12, 20), Rf='grip', Lf='claw', Rc=(-6, 6), Lc=(4, 8))
def foe(wpn): # every clip of a family carries its weapon for the checks and the sheets
    def d(f):
        def g(): a = f(); a.wpn = wpn; return a
        g.__name__ = f.__name__; return clip(g)
    return d
husk = foe('blade'); brute = foe('gada'); yantra = foe('none')
@husk
def Husk_Idle():
    a = Act('Husk_Idle', 3.2, loop=True); a.plant(**HF); a.k(0, **HB); a.k(.9, hip=(-.05, -.12, .03), hr=(8, 14, 5), ch=(-8, 40, 12), hd=(0, 18, 26)); a.k(1.5, hip=(-.02, -.11, .01), ch=(-2, 37, 7), hd=(20, 6, 14), L=('c', .1, -.4, .25)); a.k(2.4, hip=(.0, -.1, .0), hr=(12, 11, 1), ch=(2, 33, 5), hd=(16, 10, 8), L=('c', .14, -.44, .16)); a.again(3.2)
    a.then(lambda c, t: jerk(c, t, 21, 1., 3.2)); return a
@husk
def Husk_Walk(): # captured stumble, mirrored so that the left leg is the dead one
    c, d = cycle('120_22', 6.2, 7.57, 34); v = np.array([0, 0, d]); stretch(c, 1.14); v = v * 1.14; n = len(c['hip']); T = (n - 1) / FPS; t = np.arange(n) / FPS; c['hip'][:, 1] -= .045; addrot(c, 'chQ', -3, 12, 5); hands(c, 'grip', 'claw'); e = to_ypr(c['hdQ']); c['hdQ'] = qalign(ypr(e[:, 0] * .35 + 6, 10 + (e[:, 1] - e[:, 1].mean()) * .45, e[:, 2] * .5 + 16)); calm(c, 'R', (.2, -.95, .16), .55, .9); calm(c, 'L', (.3, -.8, .5), .8, .78, .9)
    c['hwR'] = np.tile(wristQ(4., -30., -8., 'R'), (n, 1)); c['hwL'] = np.tile(wristQ(36., -10., 18., 'L'), (n, 1)); jerk(c, t, 31, .8, T); return loopclip('Husk_Walk', c, v, wpn='blade', slow=.8, lim=.035, lift=.025)
def calm(c, s, mean, gain, r, rg=.5): from clips_move import calm_arm; return calm_arm(c, s, mean, gain, r, rg)
@husk
def Husk_Run(): # falls forward and keeps catching itself; the bad leg swings out stiff, the arms are only carried
    c, v = run(name='09_01', a=.05, b=.78, F=22); n = len(c['hip']); T = (n - 1) / FPS; t = np.arange(n) / FPS; on = contacts(c, v, .03, 1.2); p = 2 * np.pi * t / T; L_ = plants(on['L'], True)[0]; ph = 2 * np.pi * ((L_[0] + L_[1]) / 2 / (n - 1)) # the moment the bad leg carries
    k = .5 + .5 * np.cos(p - ph); c['hip'][:, 1] -= .05 + .05 * k; c['hip'][:, 0] += .03 * np.sin(p - ph); addrot(c, 'hipQ', 6 - 8 * k, 8 + 4 * k, 5 * (k - .5)); addrot(c, 'chQ', -6 + 8 * k, 20 + 6 * k, 8 - 10 * k); e = to_ypr(c['hdQ']); c['hdQ'] = qalign(ypr(4 + 5 * np.sin(p), -2 + 7 * k, 14 + 8 * np.sin(p - 1)))
    hands(c, 'grip', 'claw'); calm(c, 'R', (.38, -.8, -.34), .6, .9); calm(c, 'L', (.5, -.62, -.1), .9, .84, .9); c['hwR'] = np.tile(wristQ(0., -30., -20., 'R'), (n, 1)); c['hwL'] = np.tile(wristQ(40., -10., 20., 'L'), (n, 1)); sw = (c['fpL'][:, 1] - c['fpL'][:, 1].min())[:, None]; c['fpL'] = c['fpL'] * [1, .62, 1] + [1, 0, 0] * np.array([.02]) + sw * [.35, 0, 0]; fy = to_ypr(c['fqL']); c['fqL'] = qalign(ypr(fy[:, 0] + 12, fy[:, 1] * .75, fy[:, 2])); jerk(c, t, 41, .7, T); return loopclip('Husk_Run', c, v, wpn='blade', slow=1.3, lim=.035)
@husk
def Husk_Atk_A(): # the blade goes up in three hitches, hangs, and the whole body falls after it
    a = Act('Husk_Atk_A', 1.95, travel=lambda t: .55 * ease(t, .9, 1.1), lag=dict(hd=.05, L=.05)); z = .55; a.plant(**HF); a.foot('R', .3); a.foot('R', .5, heel=-10, z=.2); a.foot('R', .84, heel=-10, z=.2); a.step('R', .88, 1.02, (-.16, .17 + z, -6), h=.07, peel=14, strike=-10); a.foot('L', .9, heel=8); a.foot('L', 1.02, heel=52, z=-.02); a.foot('L', 1.3, z=.1, heel=58); a.foot('L', 1.62, x=.24, z=.28, heel=30, yaw=38); a.foot('L', 1.85, x=.2, z=-.15 + z, heel=4, yaw=30); a.foot('L', 1.95, heel=0)
    a.k(0, **HB); a.k(.16, hip=(-.04, -.12, -.01), hr=(-4, 8, 4), ch=(-22, 26, 12), hd=(-4, 10, 14), R=('w', -.52, 1.02, .08), Re=(.6, .0, -.8), Rh=(-.4, .3, .86), L=('c', .1, -.34, .34)); a.k(.24, R=('w', -.53, 1.06, .07)); a.k(.32, hip=(-.05, -.1, -.06), hr=(-14, 2, 5), ch=(-38, 12, 15), hd=(-10, 8, 8), R=('w', -.58, 1.42, -.06), Re=(.8, .0, -.5), Rh=(-.3, .8, -.4)); a.k(.42, R=('w', -.575, 1.45, -.07))
    a.k(.52, hip=(-.06, -.09, -.11), hr=(-20, -3, 6), ch=(-52, -6, 18), hd=(-14, 4, 2), R=('w', -.46, 1.76, -.2), Re=(.9, .2, -.1), Rh=(.1, .45, -.88), L=('c', .1, -.1, .5), Le=(.7, -.6, .2)); a.k(.86, hip=(-.065, -.1, -.13), hr=(-22, -4, 6), ch=(-56, -9, 19), hd=(-15, 2, -2), R=('w', -.45, 1.77, -.24), L=('c', .09, -.07, .52))
    a.k(.97, hip=(-.01, -.12, .34), hr=(-2, 14, 0), ch=(-8, 30, 2), hd=(-2, 16, 6), R=('w', -.28, 1.46, .95), Re=(.8, -.2, .1), Rh=(-.05, .5, .86), L=('c', .3, -.3, .2)); a.k(1.03, hip=(.0, -.2, .5), hr=(10, 28, -3), ch=(20, 52, -8), hd=(6, 34, 8), R=('w', .02, .84, 1.16), Re=(.7, -.5, .2), Rh=(.25, -.55, .8), L=('c', .36, -.28, -.1), Le=(.4, .2, -.9))
    a.k(1.1, hip=(.02, -.25, .55), hr=(18, 34, -4), ch=(36, 64, -12), hd=(14, 52, 12), R=('w', .28, .56, .96), Re=(.5, -.5, .5), Rh=(.6, -.62, .5)); a.k(1.38, hip=(.02, -.245, .54), hr=(17, 33, -4), ch=(33, 64, -11), hd=(16, 58, 20), R=('w', .24, .54, .96), L=('c', .14, -.5, .1)); a.k(1.5, hip=(.0, -.18, .56), hr=(14, 24, -1), ch=(18, 50, 0), hd=(10, 26, 24), R=('w', .0, .66, .94), Rh=(.2, -.7, .68)); a.k(1.95, **{**HB, 'hip': (-.03, -.1, .02 + z)})
    a.then(lambda c, t: jerk(c, t, 51, .9, None, bump(t, .1, .6, .9) + ease(t, 1.2, 1.5) * (1 - ease(t, 1.75, 1.93)))); a.then(lambda c, t: drag(c, 'R', .02, 16)); return a
@husk
def Husk_Atk_B(): # wound up across the body, cut back to the right; the arm flies further than the shoulder can follow
    a = Act('Husk_Atk_B', 1.65, travel=lambda t: .5 * ease(t, .96, 1.14), lag=dict(hd=.05, L=.04)); z = .5; a.plant(**HF); a.step('R', .94, 1.07, (-.2, .17 + z, -20), h=.06, peel=20, strike=-8); a.foot('L', .96, heel=10); a.foot('L', 1.08, heel=46, yaw=14); a.foot('L', 1.25, heel=40, z=.12, yaw=10); a.foot('L', 1.5, x=.2, z=-.15 + z, heel=10, yaw=28); a.foot('L', 1.62, heel=0, yaw=30)
    a.k(0, **HB); a.k(.14, hip=(-.01, -.14, .02), hr=(20, 14, 0), ch=(20, 36, 2), hd=(12, 14, 14), R=('w', .02, .9, .46), Re=(.4, -.4, .5), Rh=(.5, -.3, .8)); a.k(.24, R=('w', .04, .92, .45)); a.k(.34, hip=(.02, -.17, .0), hr=(28, 15, -2), ch=(46, 32, -6), hd=(18, 12, 4), R=('w', .26, 1.06, .36), Re=(.4, -.5, .7), Rh=(.85, .1, .2), L=('c', .16, -.3, -.06), Le=(.4, .1, -.9)); a.k(.44, R=('w', .27, 1.07, .35))
    a.k(.56, hip=(.04, -.19, -.04), hr=(34, 16, -3), ch=(64, 28, -10), hd=(20, 10, -6), R=('w', .42, 1.12, .2), Re=(.3, -.5, .8), Rh=(.62, .3, -.7), L=('c', .2, -.24, -.2)); a.k(.93, hip=(.045, -.2, -.05), hr=(36, 17, -3), ch=(69, 29, -11), hd=(20, 8, -10), R=('w', .43, 1.12, .16)); a.k(1.02, hip=(.0, -.16, .32), hr=(8, 10, 0), ch=(20, 18, 0), hd=(6, 10, 2), R=('w', .1, 1.22, .92), Re=(.6, -.4, .5), Rh=(.75, .1, .65), L=('c', .4, -.14, .1))
    a.k(1.08, hip=(-.04, -.14, .44), hr=(-14, 6, 3), ch=(-28, 10, 6), hd=(-4, 8, 8), R=('w', -.5, 1.28, .98), Re=(.7, -.5, .1), Rh=(-.55, .1, .85), L=('c', .4, -.12, .2)); a.k(1.16, hip=(-.07, -.13, .48), hr=(-28, 2, 4), ch=(-62, 4, 10), hd=(-12, 6, 12), R=('w', -.84, 1.3, .36), Re=(.6, -.6, -.3), Rh=(-.75, .2, -.6)); a.k(1.34, hip=(-.07, -.14, .48), hr=(-27, 3, 4), ch=(-60, 10, 10), hd=(-10, 12, 18), R=('w', -.82, 1.18, .28), L=('c', .2, -.36, .24)); a.k(1.65, **{**HB, 'hip': (-.03, -.1, .02 + z)})
    a.then(lambda c, t: jerk(c, t, 61, .9, None, bump(t, .1, .6, .93) + ease(t, 1.25, 1.4) * (1 - ease(t, 1.5, 1.63)))); a.then(lambda c, t: drag(c, 'R', .02, 16)); return a
@husk
def Husk_Lunge(): # folds down over the good leg until something gives, then it is all in the air behind the point of the blade
    D = 3.6; a = Act('Husk_Lunge', 2.6, travel=lambda t: D * (.96 * ease(np.clip((t - 1.14) / .5 * .5 + .0, 0, .5), -.02, .52) + .04 * ease(t, 1.5, 1.9)), lag=dict(hd=.04, L=.03)); a.plant(**HF); a.foot('L', .2); a.foot('L', .5, heel=24, z=-.22); a.foot('L', 1.12, heel=34, z=-.24); a.foot('L', 1.2, heel=60, z=-.2); a.foot('L', 1.36, x=.18, z=.7, y=.42, heel=84); a.foot('L', 1.56, x=.2, z=2.3, y=.3, heel=72); a.foot('L', 1.68, x=.2, z=D - .5, y=.0, heel=60); a.foot('L', 1.95, z=D - .42, heel=54); a.foot('L', 2.3, x=.24, z=D - .28, heel=26, yaw=36); a.foot('L', 2.5, x=.2, z=D - .15, heel=0, yaw=30)
    a.foot('R', 1.1); a.foot('R', 1.18, heel=26); a.foot('R', 1.26, heel=62, z=.3); a.foot('R', 1.38, x=-.16, z=1.2, y=.36, heel=60); a.foot('R', 1.5, z=3.0, y=.2, heel=-6); a.foot('R', 1.58, x=-.16, z=D + .1, y=0, heel=-14, yaw=-8); a.foot('R', 1.66, z=D + .17, heel=0); a.foot('R', 2.55, yaw=-12)
    a.k(0, **HB); a.k(.2, hip=(-.05, -.2, .0), hr=(4, 16, 4), ch=(-16, 44, 10), hd=(-2, 6, 14), R=('w', -.46, .8, .0), Re=(.4, .2, -.9), Rh=(-.2, -.1, .97), L=('c', .14, -.3, .36)); a.k(.32, hip=(-.05, -.21, .0)); a.k(.46, hip=(-.07, -.34, .0), hr=(-8, 24, 5), ch=(-38, 56, 12), hd=(-6, -4, 8), R=('w', -.46, .74, -.24), Rh=(-.1, .05, 1), L=('c', .1, -.16, .48), Le=(.7, -.4, 0)); a.k(1.06, hip=(-.075, -.4, -.02), hr=(-12, 28, 5), ch=(-48, 62, 13), hd=(-8, -10, 2), R=('w', -.45, .74, -.34))
    a.k(1.17, hip=(-.05, -.36, .1), hr=(-8, 32, 4), ch=(-40, 60, 10), hd=(-4, -4, 2), R=('w', -.46, .78, -.16)); a.k(1.3, hip=(.0, -.02, 1.02), hr=(4, 44, 0), ch=(10, 54, -2), hd=(0, 14, 4), R=('w', -.26, 1.18, 1.72), Re=(.7, -.5, -.3), Rh=(.02, .1, .99), L=('w', .2, 1.16, 1.5), Le=(.7, -.5, -.3)); a.k(1.46, hip=(.0, -.05, 2.5), hr=(10, 50, -2), ch=(26, 62, -5), hd=(2, 20, 4), R=('w', -.12, 1.04, 3.42), Rh=(.03, .0, 1), L=('w', .46, .98, 2.56), Le=(.5, .1, -.8))
    a.k(1.6, hip=(.0, -.28, D - .24), hr=(10, 40, -2), ch=(22, 66, -5), hd=(4, 30, 8), R=('w', -.1, .74, D + .62), Rh=(.05, -.2, .98), L=('w', .5, .6, D - .1)); a.k(1.72, hip=(.0, -.38, D - .14), hr=(10, 38, -2), ch=(20, 72, -5), hd=(8, 50, 12), R=('w', -.12, .52, D + .62), Rh=(.1, -.3, .95), L=('w', .44, .42, D + .2), Le=(.6, .3, -.7)); a.k(2.02, hip=(.0, -.36, D - .14), hr=(10, 36, -1), ch=(16, 70, 0), hd=(10, 56, 20), R=('w', -.14, .5, D + .58), L=('w', .42, .5, D + .2))
    a.k(2.18, hip=(-.02, -.26, D - .06), hr=(10, 24, 2), ch=(6, 52, 8), hd=(8, 20, 24), R=('c', .12, -.5, .2), Re=(.5, -.1, -.85), Rh=(-.1, -.6, .8), L=('c', .12, -.45, .24), Le=(.7, .1, -.7)); a.k(2.6, **{**HB, 'hip': (-.03, -.1, .02 + D)}); a.then(lambda c, t: jerk(c, t, 71, 1., None, bump(t, .1, .7, 1.15) + ease(t, 1.8, 2.1) * (1 - ease(t, 2.4, 2.58)))); return a
@husk
def Husk_Hurt(): # no flesh to take it: the blow goes straight through and everything above the hips rattles
    a = Act('Husk_Hurt', .6, lag=dict(hd=.03, R=.04, L=.03)); a.plant(**HF); a.step('R', .04, .18, (-.2, .0, -16), h=.04, peel=16, strike=8); a.foot('R', .24, heel=0); a.step('R', .36, .54, (-.17, .17, -12), h=.03, peel=10, strike=0); a.foot('L', .08, heel=6); a.foot('L', .3, heel=0)
    a.k(0, hip=(-.02, -.11, -.02), hr=(8, 8, 2), ch=(6, 24, 4), hd=(10, 18, 16), R=('c', .14, -.5, .14), Re=(.5, -.1, -.85), Rh=(-.2, -.6, .78), L=('c', .2, -.36, .28), Le=(.7, .1, -.7), Rf='grip', Lf='claw', Rc=(-6, 6), Lc=(4, 8)); a.k(.06, hip=(-.02, -.1, -.12), hr=(-4, -2, 4), ch=(-34, -6, 16), hd=(-30, -24, 26), R=('c', .36, -.36, .2), Rh=(-.7, -.1, .7), L=('c', .44, -.06, .34)); a.k(.13, hip=(-.03, -.14, -.17), hr=(-6, 2, 5), ch=(-38, 8, 18), hd=(-34, -32, 34), R=('c', .38, -.34, .06), L=('c', .4, .04, .36))
    a.k(.26, hip=(-.02, -.17, -.12), hr=(6, 14, 2), ch=(-6, 46, 4), hd=(2, 36, 6), R=('c', .14, -.5, .18), Rh=(-.1, -.7, .7), L=('c', .1, -.46, .22)); a.k(.6, **HB); a.then(lambda c, t: jerk(c, t, 81, .8, None, bump(t, .1, .3, .58))); return a
@husk
def Husk_Death(): # string cut: head, then spine, then the knees at different times, and a heap
    a = Act('Husk_Death', 1.3, lag=dict(hd=.0, R=.04, L=.04)); a.plant(**HF); a.foot('L', .12); a.foot('L', .34, heel=50, z=-.2, x=.18); a.foot('L', .55, heel=80, z=-.26); a.foot('L', .9, heel=92, z=-.3); a.foot('R', .3, heel=6); a.foot('R', .5, heel=44, z=.1); a.foot('R', .68, x=-.18, z=-.06, heel=68, y=.04); a.foot('R', .82, z=-.28, heel=86, y=0, yaw=6); a.foot('R', 1.0, heel=94, z=-.3, yaw=16)
    a.k(0, hip=(-.03, -.1, .0), hr=(6, 4, 3), ch=(-10, 10, 10), hd=(-8, -24, 20), R=('c', .2, -.44, .16), Re=(.5, -.1, -.85), Rh=(-.4, -.4, .8), L=('c', .26, -.3, .3), Le=(.7, .1, -.7), Rf='grip', Lf='claw'); a.k(.14, hip=(-.02, -.12, .0), hr=(6, 8, 2), ch=(0, 30, 2), hd=(8, 40, -10), R=('c', .12, -.52, .1), Rh=(-.2, -.8, .5), L=('c', .1, -.5, .12), Lf='loose'); a.k(.34, hip=(.03, -.34, .0), hr=(16, 20, -8), ch=(14, 56, -14), hd=(20, 70, -20), R=('w', -.34, .52, .2), Rf='loose')
    a.k(.5, hip=(.03, -.44, .0), hr=(12, 14, -6), ch=(6, 50, -8), hd=(10, 78, 10), R=('w', -.38, .34, .3), Rh=(-.3, -.3, .9), L=('w', .36, .4, .26)); a.k(.7, hip=(.0, -.58, -.04), hr=(4, 30, 0), ch=(0, 74, 6), hd=(-8, 84, 24), R=('w', -.42, .09, .42), Re=(.6, .1, -.7), Rh=(-.5, .0, .86), L=('w', .36, .1, .44), Le=(.6, .2, -.7)); a.k(.84, hip=(-.01, -.68, -.1), hr=(0, 48, 3), ch=(-6, 98, 10), hd=(-22, 104, 30), R=('w', -.44, .06, .48), L=('w', .38, .06, .5), Lp=((.2, 0, 1), (0, -1, 0)), Lf='relax'); a.k(.92, hip=(-.01, -.66, -.1), ch=(-6, 95, 10), hd=(-23, 100, 30)); a.k(1.04, hip=(-.012, -.69, -.1), hr=(0, 50, 3), ch=(-6, 101, 11), hd=(-25, 108, 32)); a.k(1.3, hip=(-.012, -.692, -.1)); return a


@husk
def Husk_Stagger(): # open: knees knocking, the blade point on the ground holds up what the spine will not
    a = Act('Husk_Stagger', 1.6, loop=True); a.plant(L=(.22, -.08, 34), R=(-.19, .16, -4)); a.k(0, hip=(-.05, -.24, .0), hr=(6, 22, 5), ch=(-4, 62, 12), hd=(4, 66, 22), R=('w', -.36, .62, .3), Re=(.6, .2, -.8), Rh=(-.1, -.72, .68), L=('c', .1, -.5, .12), Le=(.7, .1, -.7), Lw=(30, -12, 20), Rf='grip', Lf='loose'); a.k(.5, hip=(.02, -.27, .03), hr=(8, 24, -3), ch=(4, 66, -2), hd=(14, 74, 2), L=('c', .2, -.48, .14)); a.k(.95, hip=(.04, -.22, .0), hr=(10, 20, -4), ch=(8, 56, -8), hd=(18, 50, -14), L=('c', .14, -.5, .1)); a.again(1.6)
    a.then(lambda c, t: jerk(c, t, 91, .8, 1.6)); return a
def crawl(a, T0=0.):
    a.plant(L=(.17, -.87, -14, .01, 150), R=(-.16, -.85, 14, .01, 150)); a.foot('L', 0, toe=0); a.foot('R', 0, toe=0); return a
CR = dict(hip=(0, -.79, .12), hr=(0, 80, 0), ch=(0, 64, 0), hd=(0, 18, 6), R=('w', -.34, .09, .84), Re=(.8, .3, -.3), Rh=(-.25, .05, .95), L=('w', .32, .07, .62), Le=(.8, .3, -.3), Lp=((.05, .05, 1), (0, -1, 0)), Rf='grip', Lf='claw')
@husk
def Husk_Crawl(): # the legs are gone; it hauls itself on its hands, chest slapping down between pulls. 0.42 m a cycle
    d, T = .42, 1.1; a = crawl(Act('Husk_Crawl', T, loop=True, lag=dict(hd=-.04, R=0, L=0))); v = d / T; Z_ = lambda t, z: z # hands are given in the body's own space: planted ones run back at the speed of the crawl
    P0 = lambda z0, t, t0: z0 - v * (t - t0); y = .07
    a.k(0, **{**CR, 'hr': (8, 80, -5), 'ch': (16, 66, -8), 'hd': (6, 20, 2), 'R': ('w', -.34, y + .02, P0(.94, 0, 0)), 'L': ('w', .33, y, P0(.94, 0, -.55))}); a.k(.14, hip=(.0, -.785, .13), hr=(4, 78, -2), ch=(8, 58, -2), hd=(2, 12, 6), R=('w', -.34, y + .02, P0(.94, .14, 0)), L=('w', .38, .2, .74)); a.k(.34, hip=(.0, -.79, .14), hr=(-5, 80, 4), ch=(-10, 62, 6), hd=(-4, 16, 12), R=('w', -.33, y + .02, P0(.94, .34, 0)), L=('w', .36, .22, .98)); a.k(.46, R=('w', -.33, y + .02, P0(.94, .46, 0)), L=('w', .33, y, .96), ch=(-14, 68, 8), hd=(-6, 24, 12))
    a.k(.55, hr=(-8, 80, 5), ch=(-16, 67, 8), hd=(-6, 22, 12), R=('w', -.33, y + .02, P0(.94, .55, 0)), L=('w', .33, y, P0(.94, .55, .55))); a.k(.69, hr=(-4, 78, 2), ch=(-8, 58, 2), hd=(-2, 12, 8), R=('w', -.4, .2, .72), L=('w', .33, y, P0(.94, .69, .55))); a.k(.89, hip=(.0, -.79, .14), hr=(5, 80, -4), ch=(10, 62, -6), hd=(4, 16, 2), R=('w', -.38, .24, .98), L=('w', .33, y, P0(.94, .89, .55))); a.k(1.01, R=('w', -.34, y + .02, .96), L=('w', .33, y, P0(.94, 1.01, .55)), ch=(14, 68, -8), hd=(6, 24, 2)); a.again(T)
    a.then(lambda c, t: jerk(c, t, 101, .5, T, left=False)); a.mps = v; return a
@husk
def Husk_CrawlAtk(): # up on the left arm, the blade swung flat at the ankles, and down on its face
    a = crawl(Act('Husk_CrawlAtk', 2.15, lag=dict(hd=.02))); s = {**CR, 'R': ('w', -.34, .09, .8), 'L': ('w', .33, .07, .7)}; a.k(0, **s); a.k(.3, hip=(.02, -.78, .12), hr=(-4, 78, 6), ch=(-16, 48, 12), hd=(-4, 0, 8), R=('w', -.55, .26, .6), Re=(.8, .3, -.5), Rh=(-.6, .5, .6)); a.k(.55, hip=(.03, -.77, .12), hr=(-8, 76, 9), ch=(-34, 38, 18), hd=(-8, -8, 0), R=('w', -.64, .5, .34), Rh=(-.6, .78, .1)); a.k(1.02, ch=(-38, 35, 20), hd=(-9, -10, -4), R=('w', -.64, .54, .3), Rh=(-.6, .8, .0))
    a.k(1.12, hr=(0, 78, 2), ch=(-6, 48, 4), hd=(-2, 0, 4), R=('w', -.42, .3, .96), Re=(.8, .1, .2), Rh=(-.55, .12, .82)); a.k(1.2, hr=(6, 79, -4), ch=(20, 54, -8), hd=(4, 8, 8), R=('w', .06, .2, 1.1), Rh=(.6, .06, .8)); a.k(1.3, hip=(.02, -.785, .12), hr=(10, 80, -6), ch=(30, 66, -10), hd=(10, 34, 14), R=('w', .2, .12, 1.0), Rh=(.85, .0, .4)); a.k(1.62, hr=(8, 80, -4), ch=(22, 70, -8), hd=(10, 44, 18), R=('w', .1, .1, .98), Rh=(.6, .03, .8)); a.k(2.15, **s)
    a.then(lambda c, t: jerk(c, t, 111, .8, None, bump(t, .2, .7, 1.05) + ease(t, 1.4, 1.6) * (1 - ease(t, 1.9, 2.12)), left=False)); return a

# ================================================================ brute: a fired-clay giant with a stone mace. Nothing starts or stops quickly
BF = dict(L=(.27, .16, 14), R=(-.3, -.14, -36))
BB = dict(hip=(.0, -.14, -.03), hr=(-8, 9, 0), ch=(-10, 30, 2), hd=(-2, 12, 0), R=('w', -.38, 1.25, .3), Re=(.5, -.85, .1), Rh=(.0, .4, -.92), L=('c', .3, -.44, .14), Le=(.6, .1, -.8), Lw=(12, 4, -10), Rf='grip', Lf='loose')
def heavy(c, t, T=None, k=1., seed=3): # breath of something big, and flesh that arrives late
    k = k * 1.4; p = 2 * np.pi * t / (T or 2.4); c['chQ'] = qmul(c['chQ'], ypr(0 * t, -2.4 * k * np.sin(p), 0 * t)); c['hip'] = c['hip'] + np.stack([0 * t, -.006 * k * (1 + np.sin(p - .7)), 0 * t], -1); c['hdQ'] = qmul(ypr(0 * t, 1.2 * k * np.sin(p - .6)), c['hdQ'])
    for s in 'LR': c['cl' + s] = c['cl' + s] + np.stack([2.4 * k * np.sin(p - .2), 0 * t], -1)
    return c
@brute
def Brute_Idle():
    a = Act('Brute_Idle', 4.8, loop=True); a.plant(**BF); a.k(0, **BB); a.k(1.5, hip=(-.045, -.15, -.03), hr=(-10, 9, 2), ch=(-14, 32, 4), hd=(8, 14, 2)); a.k(2.6, hip=(-.02, -.14, -.03), hd=(-20, 8, -2), ch=(-12, 29, 3)); a.k(3.8, hip=(.045, -.152, -.02), hr=(-6, 9, -2), ch=(-7, 32, 0), hd=(-4, 15, 0)); a.again(4.8); a.then(lambda c, t: heavy(c, t, 2.4)); return a
def hold_arm(c, d, s): # an arm from a key pose, kept over a moving body
    p = pose({**DEF, **d}, 'hold'); n = len(c['hip'])
    for k in ('ad', 'ar', 'ae', 'cl', 'hw', 'fg'): c[k + s] = np.tile(p[k + s], (n, 1))
    return c
@brute
def Brute_Walk(): # captured from a heavyset walker, slowed, widened, sunk into the knees
    c, d = cycle('17_08', 2.5, 4.25, 44); v = np.array([0, 0, d]); c = sym(c, v, .5); stretch(c, 1.08); v = v * 1.08; n = len(c['hip']); T = (n - 1) / FPS; t = np.arange(n) / FPS; c['hip'][:, 1] -= .07
    for s in 'LR': c['fp' + s] += [SG[s] * .1, 0, 0]; c['fq' + s] = qalign(qmul(np.broadcast_to(ypr(SG[s] * 14), c['fq' + s].shape), c['fq' + s])); c['kn' + s] = nrm(rot(ypr(SG[s] * 12), c['kn' + s]))
    c['hip'][:, 0] = (c['hip'][:, 0] - c['hip'][:-1, 0].mean()) * 1.9; addrot(c, 'chQ', 0, 20, 0); level(c, 9, .4); calm(c, 'L', (.5, -.84, .12), 1.05, .88, .8); hold_arm(c, BB, 'R'); c['fgL'] = np.tile(HANDS['loose']['L'], (n, 1)); c['hwL'] = np.tile(wristQ(12., 4., -8., 'L'), (n, 1)); p = 2 * np.pi * t / T * 2; c['clR'] = c['clR'] + np.stack([3 * np.sin(p), 0 * p], -1); return loopclip('Brute_Walk', c, v, wpn='gada', slow=.7, lim=.03, lift=.045)
@brute
def Brute_Slam(): # off the shoulder, both hands, the hips go under it, a long look down, and everything he weighs
    a = Act('Brute_Slam', 2.9, travel=lambda t: .55 * ease(t, 1.16, 1.4), lag=dict(hd=-.03)); z = .55; a.plant(**BF); a.foot('L', .3); a.step('R', .3, .62, (-.34, -.2, -44), h=.05, peel=14, strike=0); a.foot('L', .9); a.foot('L', 1.0, heel=6); a.foot('L', 1.14, heel=14); a.step('L', 1.14, 1.36, (.3, .22 + z, 12), h=.14, peel=24, strike=-12); a.foot('L', 1.4, heel=0); a.foot('R', 1.0); a.foot('R', 1.2, heel=14); a.foot('R', 1.42, heel=44, yaw=-34, z=-.16); a.foot('R', 2.0, heel=42); a.step('R', 2.15, 2.5, (-.3, -.14 + z, -36), h=.06, peel=42, strike=0); a.step('L', 2.5, 2.8, (.27, .16 + z, 14), h=.04, peel=12, strike=0)
    a.k(0, **BB); a.k(.34, hip=(-.05, -.16, -.03), hr=(-20, 6, 2), ch=(-32, 22, 6), hd=(-4, 10, 2), R=('w', -.48, 1.14, .22), Re=(.6, -.6, -.5), Rh=(-.35, .75, .4), L=('w', .0, 1.12, .5), Le=(.8, -.4, -.2)); a.k(.64, hip=(-.05, -.27, -.05), hr=(-24, 14, 2), ch=(-38, 34, 6), hd=(-4, 8, 2), R=('w', -.4, .88, .34), Rh=(-.55, .25, .75), L=('w', -.14, .84, .46))
    a.k(.96, hip=(-.01, -.07, -.1), hr=(-10, -6, 1), ch=(-16, -16, 3), hd=(-2, 10, 0), R=('w', -.12, 1.94, .08), Re=(.9, .2, .1), Rh=(.0, .5, -.86), L=('w', .06, 1.84, .16)); a.k(1.16, hip=(.0, -.05, -.12), hr=(-8, -9, 0), ch=(-12, -22, 2), hd=(-1, 16, 0), R=('w', -.1, 1.97, .0), Rh=(.0, .3, -.95)); a.k(1.24, hip=(.0, -.04, -.02), hr=(-4, -5, 0), ch=(-6, -18, 0), hd=(0, 22, 0), R=('w', -.1, 1.98, .08), Rh=(.0, .55, -.84))
    a.k(1.34, hip=(.0, -.16, .38), hr=(0, 18, 0), ch=(0, 32, 0), hd=(0, 30, 0), R=('w', -.08, 1.4, 1.1), Re=(.8, -.4, .1), Rh=(.0, .75, .66)); a.k(1.42, hip=(.0, -.34, .56), hr=(1, 32, 0), ch=(2, 62, 0), hd=(0, 38, 0), R=('w', -.1, .44, 1.16), Re=(.5, .1, -.85), Rh=(.1, -.3, .95)); a.k(1.52, hip=(.0, -.42, .58), hr=(1, 36, 0), ch=(2, 72, 0), hd=(0, 52, 0), R=('w', -.1, .4, 1.14), Rh=(.1, -.26, .96))
    a.k(1.62, hip=(.0, -.38, .57), ch=(2, 68, 0), hd=(0, 44, 0)); a.k(2.02, hip=(.0, -.37, .56), hr=(1, 34, 0), ch=(2, 66, 0), hd=(0, 34, 0), R=('w', -.1, .41, 1.14)); a.k(2.3, hip=(-.02, -.26, .5), hr=(-8, 20, 1), ch=(-14, 44, 2), hd=(-2, 18, 0), R=('w', -.24, .8, .98), Re=(.6, -.4, -.5), Rh=(-.15, -.25, .95), L=('c', .16, -.38, .3), Le=(.6, -.2, -.7)); a.k(2.6, hip=(-.02, -.15, .54), hr=(-12, 7, 1), ch=(-20, 24, 4), hd=(-2, 9, 0), R=('w', -.46, 1.12, .72), Rh=(-.3, .88, .3), L=('c', .28, -.44, .16)); a.k(2.9, **{**BB, 'hip': (0, -.14, -.03 + z)})
    a.then(lambda c, t: two_hand(c, -.24, ease(t, .3, .56) * (1 - ease(t, 2.05, 2.3)))); return a
@brute
def Brute_Sweep(): # wound so far round that only the feet hold him; the mace leads, the body is dragged through after it
    a = Act('Brute_Sweep', 2.55, travel=lambda t: .5 * ease(t, 1.06, 1.3), lag=dict(hd=-.02)); z = .5; a.plant(**BF); a.step('R', .25, .6, (-.3, -.34, -74), h=.05, peel=14, strike=0); a.foot('L', .5, heel=0); a.foot('L', .8, heel=10, yaw=0); a.foot('L', 1.04, heel=14); a.step('L', 1.04, 1.24, (.34, .2 + z, 34), h=.07, peel=26, strike=-8); a.foot('R', 1.12); a.foot('R', 1.27, heel=44, yaw=-50, z=-.2); a.step('R', 1.3, 1.62, (-.2, .46 + z, 14), h=.09, peel=40, strike=-6); a.foot('L', 1.5, yaw=46); a.foot('L', 1.9, yaw=50); a.step('L', 1.95, 2.25, (.27, .16 + z, 14), h=.05, peel=14, strike=0); a.step('R', 2.15, 2.48, (-.3, -.14 + z, -36), h=.05, peel=20, strike=0)
    a.k(0, **BB); a.k(.34, hip=(-.05, -.16, -.05), hr=(-24, 7, 2), ch=(-44, 20, 6), hd=(-6, 8, 2), R=('w', -.56, 1.24, .0), Re=(.7, -.5, -.5), Rh=(-.5, .6, -.5), L=('w', -.08, 1.14, .36), Le=(.8, -.4, .1)); a.k(.74, hip=(-.1, -.24, -.12), hr=(-46, 8, 4), ch=(-84, 20, 8), hd=(-12, 10, 3), R=('w', -.52, 1.06, -.42), Re=(.5, .0, -.9), Rh=(-.3, .12, -.94)); a.k(1.06, hip=(-.11, -.26, -.13), hr=(-50, 8, 4), ch=(-93, 20, 9), hd=(-14, 10, 3), R=('w', -.48, 1.05, -.5), Rh=(-.15, .1, -.98))
    a.k(1.17, hip=(-.06, -.25, .12), hr=(-28, 8, 3), ch=(-62, 20, 8), hd=(-8, 10, 2), R=('w', -.66, 1.0, .0), Re=(.7, -.1, -.6), Rh=(-.8, -.02, -.5)); a.k(1.25, hip=(.0, -.25, .36), hr=(0, 10, 1), ch=(-22, 24, 4), hd=(-2, 12, 0), R=('w', -.56, .94, .94), Re=(.8, -.3, -.2), Rh=(-.6, -.08, .8)); a.k(1.33, hip=(.04, -.25, .5), hr=(24, 12, -2), ch=(20, 28, -3), hd=(4, 14, -2), R=('w', .06, .94, 1.24), Re=(.7, -.5, .3), Rh=(.35, -.08, .93))
    a.k(1.42, hip=(.07, -.24, .56), hr=(42, 12, -4), ch=(60, 26, -8), hd=(14, 14, -3), R=('w', .54, 1.0, .96), Re=(.5, -.6, .6), Rh=(.97, .0, .2)); a.k(1.56, hip=(.08, -.2, .6), hr=(58, 10, -4), ch=(90, 20, -9), hd=(26, 12, -3), R=('w', .62, 1.12, .48), Re=(.4, -.6, .7), Rh=(.6, .25, -.76)); a.k(1.74, hip=(.06, -.2, .64), hr=(60, 12, -3), ch=(94, 24, -8), hd=(34, 18, -2), R=('w', .6, 1.08, .4), Rh=(.45, .15, -.88))
    a.k(2.02, hip=(.03, -.2, .58), hr=(34, 12, -1), ch=(48, 28, -3), hd=(14, 14, 0), R=('w', .2, .92, .95), Re=(.6, -.5, .2), Rh=(.5, -.2, .85), L=('c', .24, -.4, .24)); a.k(2.3, hip=(-.01, -.15, .52), hr=(4, 7, 0), ch=(0, 24, 2), hd=(0, 9, 0), R=('w', -.34, 1.1, .78), Re=(.6, -.6, -.3), Rh=(-.2, .85, .4), L=('c', .3, -.44, .16)); a.k(2.55, **{**BB, 'hip': (0, -.14, -.03 + z)})
    a.then(lambda c, t: two_hand(c, -.24, ease(t, .3, .6) * (1 - ease(t, 1.82, 2.05)))); return a
@brute
def Brute_Charge(): # paws the ground twice, drops the shoulder, runs 1.9 s, and needs four steps to stop
    c, v = run(name='127_07', a=.28, b=.88, F=18); c = phase(c, 11, v); stretch(c, 1.3); v = v * 1.3; T0, N = 1.4, 57; V = v[2] / 18 * FPS; F = int(round(4.45 * FPS)) + 1; t = np.arange(F) / FPS; fr = (t - T0) * FPS; i = np.round(fr).astype(int) % 18; r = {k: a[i] for k, a in c.items()}
    for k in WORLDV:
        if k in r: r[k] = r[k] - (i / 18)[:, None] * v # the gait in the body's own space
    dist_ = lambda x: V * (np.clip(x - T0 + .1, 0, .2) ** 2 / .4 + np.clip(x - T0 - .1, 0, 1.9 - .1) + np.where(x > T0 + 1.9, .55 / 2.2 * (1 - (1 - np.clip((x - T0 - 1.9) / .55, 0, 1)) ** 2.2), 0)); D_ = float(dist_(np.array([9.]))[0]); lean = dict(R=('c', .13, -.1, .26), Re=(.5, -.85, .1), Rh=(-.05, .32, -.95))
    a = Act('Brute_Charge', 4.45); a.plant(**BF); P_ = lambda t0: [a.foot('R', t0), a.foot('R', t0 + .1, heel=34, z=-.12), a.foot('R', t0 + .2, heel=12, y=.12, z=.14), a.foot('R', t0 + .27, heel=-6, y=.02, z=.16), a.foot('R', t0 + .34, heel=6, y=.0, z=-.02), a.foot('R', t0 + .44, heel=24, z=-.3)]; P_(.22); P_(.72); a.foot('R', 1.3, heel=30, z=-.3); a.foot('R', 3.3); a.foot('R', 3.32, x=-.34, z=.3, heel=-10, yaw=-40); a.foot('R', 3.9, heel=0, z=.3); a.step('R', 3.95, 4.3, (-.3, -.14, -36), h=.05, peel=14, strike=0); a.foot('L', 3.3); a.foot('L', 3.32, x=.3, z=.1, yaw=36); a.foot('L', 3.95); a.step('L', 4.1, 4.4, (.27, .16, 14), h=.04, peel=12, strike=0)
    a.k(0, **BB); a.k(.24, hip=(.05, -.17, .0), hr=(-4, 10, -2), ch=(-8, 30, -3), hd=(0, 10, 0), **lean, L=('c', .32, -.36, .24)); a.k(.5, hip=(.05, -.22, .02), hr=(-6, 16, -2), ch=(-12, 42, -3), hd=(0, 2, 0), **lean, L=('c', .26, -.26, .36), Lf='fist'); a.k(.74, hip=(.055, -.2, .0), ch=(-10, 38, -3), hd=(2, 12, -2)); a.k(1.0, hip=(.05, -.25, .03), hr=(-6, 18, -2), ch=(-12, 46, -3), hd=(0, 0, 0)); a.k(1.3, hip=(.03, -.32, -.02), hr=(-4, 24, 0), ch=(-10, 58, 0), hd=(0, 4, 0))
    a.k(3.3); a.k(3.42, hip=(.0, -.34, -.16), hr=(-20, -8, 2), ch=(-34, 10, 4), hd=(-4, 10, 0), **lean, L=('c', .4, -.2, .3), Le=(.7, .2, -.6), Lf='splay'); a.k(3.62, hip=(.0, -.3, -.02), hr=(-14, 14, 0), ch=(-24, 44, 2), hd=(-2, 24, 0), L=('c', .3, -.36, .24), Lf='loose'); a.k(3.95, hip=(-.02, -.2, .0), hr=(-12, 10, 1), ch=(-18, 32, 3), hd=(-2, 12, 0)); a.k(4.45, **BB)
    w = ease(t, T0 - .1, T0 + .14) * (1 - ease(t, T0 + 1.86, T0 + 2.04)); p = 2 * np.pi * fr / 18
    def merge(k_, tt):
        q = {k: x for k, x in r.items()}; q['hip'] = q['hip'] + [0, -.1, .06]; addrot(q, 'hipQ', 0, 8, 0); addrot(q, 'chQ', -8, 26, 0); q['hdQ'] = np.tile(ypr(0., 2., 0.), (F, 1)); 
        for s in 'LR': q['fp' + s] = q['fp' + s] + [SG[s] * .07, 0, 0]
        b = pose({**DEF, **lean, 'hr': (0, 12, 0), 'ch': (-8, 46, 0), 'hip': (0, -.15, 0), 'L': ('c', .24, -.22, .36), 'Le': (.8, -.2, -.4), 'Lf': 'fist', 'Rf': 'grip'}, 'charge'); aL = r['adL'] - r['adL'].mean(0); aR = r['adR'] - r['adR'].mean(0)
        for s, m, g in (('R', aR, .35), ('L', aL, .8)):
            for k in ('ar', 'ae', 'cl', 'hw', 'fg'): q[k + s] = np.tile(b[k + s], (F, 1))
            q['ad' + s] = nrm(b['ad' + s] + m * g)
        return mix(k_, q, w)
    a.then(merge); a.then(lambda k_, tt: soles_up(k_, False)); a.trav = D_; return a
@brute
def Brute_Hurt():
    a = Act('Brute_Hurt', .8, lag=dict(hd=.04, L=.05)); a.plant(**BF); a.step('R', .06, .28, (-.32, -.3, -44), h=.05, peel=14, strike=8); a.foot('R', .36, heel=0); a.step('R', .5, .76, (-.3, -.14, -36), h=.03, peel=10, strike=0); a.k(0, **{**BB, 'ch': (-14, 12, 4), 'hd': (-6, 14, 2)}); a.k(.1, hip=(-.03, -.13, -.1), hr=(-16, 0, 3), ch=(-32, -4, 9), hd=(-16, -12, 8), R=('w', -.44, 1.3, .06), L=('c', .46, -.22, .3), Lf='splay'); a.k(.2, hip=(-.04, -.17, -.13), hr=(-18, 2, 3), ch=(-35, 2, 10), hd=(-18, -14, 10)); a.k(.42, hip=(-.03, -.2, -.08), hr=(-12, 10, 2), ch=(-20, 34, 5), hd=(-4, 28, 2), R=('w', -.42, 1.2, .2), L=('c', .28, -.42, .22), Lf='loose'); a.k(.8, **BB); return a
CANE = dict(R=('w', -.34, .92, .5), Re=(.7, -.1, -.6), Rh=(-.12, -.93, .3))
@brute
def Brute_Stagger(): # the mace is a crutch now; the head goes round
    a = Act('Brute_Stagger', 2.8, loop=True); a.plant(L=(.3, -.06, 24), R=(-.28, .1, -20)); a.k(0, hip=(-.04, -.27, .0), hr=(-4, 22, 3), ch=(-8, 52, 6), hd=(-6, 44, 10), **CANE, L=('w', .3, .68, .42), Le=(.7, .1, -.6), Lw=(20, 0, -10), Rf='grip', Lf='loose'); a.k(.8, hip=(.02, -.31, .03), hr=(0, 24, -2), ch=(0, 58, -3), hd=(10, 56, -6), R=('w', -.33, .9, .52), L=('w', .34, .62, .46)); a.k(1.6, hip=(.045, -.25, .0), hr=(4, 19, -4), ch=(8, 46, -7), hd=(16, 32, -12), R=('w', -.34, .94, .5), L=('w', .38, .74, .4)); a.k(2.2, hip=(-.01, -.24, -.02), hr=(0, 19, 0), ch=(0, 45, 1), hd=(0, 30, 2), L=('w', .33, .74, .4)); a.again(2.8); a.then(lambda c, t: heavy(c, t, 1.4, 1.3)); return a
@brute
def Brute_Death(): # one step back, the mace comes down as a crutch, the knees go one after the other, and he leans on it until he does not
    a = Act('Brute_Death', 3.2, lag=dict(hd=.05)); a.plant(**BF); a.step('R', .06, .36, (-.32, -.34, -40), h=.05, peel=16, strike=8); a.foot('R', .44, heel=0); a.foot('L', .7); a.foot('R', .8, heel=16); a.foot('R', 1.1, x=-.24, z=-.5, heel=72, yaw=-10); a.foot('R', 2.1, heel=74); a.foot('L', 1.25, heel=10); a.foot('L', 1.6, x=.24, z=-.26, heel=66, yaw=8, y=.03); a.foot('L', 1.75, z=-.44, heel=74, y=0); a.foot('L', 2.2); a.foot('R', 2.62, z=-.62, heel=122, toe=10, yaw=10, x=-.22); a.foot('L', 2.62, z=-.58, heel=122, toe=10, yaw=-10, x=.22); a.foot('R', 2.9, z=-.73, heel=150, toe=0, y=.01); a.foot('L', 2.9, z=-.69, heel=150, toe=0, y=.01)
    a.k(0, **{**BB, 'ch': (-14, 4, 4), 'hd': (-6, -4, 4)}); a.k(.18, hip=(-.03, -.16, -.14), hr=(-16, 0, 3), ch=(-30, -8, 8), hd=(-14, -18, 8), R=('w', -.56, 1.2, .1), Re=(.6, -.6, -.4), Rh=(-.5, .5, .5), L=('c', .44, -.2, .3)); a.k(.6, hip=(-.05, -.24, -.12), hr=(-10, 14, 3), ch=(-16, 38, 6), hd=(-4, 40, 6), R=('w', -.46, .94, .44), Re=(.7, -.1, -.6), Rh=(-.15, -.9, .36), L=('c', .24, -.46, .2)); a.k(.84, hip=(-.04, -.26, -.12), R=('w', -.46, .92, .45))
    a.k(1.12, hip=(-.03, -.44, -.06), hr=(-6, 12, 2), ch=(-10, 40, 5), hd=(0, 48, 8), R=('w', -.42, .92, .48), L=('w', .34, .62, .34), Le=(.7, .1, -.6)); a.k(1.3, hip=(-.02, -.45, -.04), R=('w', -.42, .91, .48)); a.k(1.76, hip=(.0, -.5, -.06), hr=(-2, 10, 0), ch=(-4, 34, 2), hd=(2, 30, 4), R=('w', -.38, .9, .46), Rh=(-.1, -.93, .32), L=('w', .36, .42, .3)); a.k(2.08, hip=(.0, -.5, -.02), hr=(0, 16, 0), ch=(0, 42, -2), hd=(4, 52, 2), R=('w', -.37, .88, .5), Rf='loose')
    a.k(2.38, hip=(.01, -.58, .12), hr=(2, 46, -2), ch=(8, 66, -6), hd=(12, 66, -4), R=('w', -.46, .42, .82), Re=(.7, .2, -.5), Rh=(-.3, -.3, .9), L=('w', .44, .24, .62), Lp=((.1, .2, .95), (0, -1, 0))); a.k(2.58, hip=(.01, -.74, .28), hr=(2, 84, -2), ch=(10, 84, -6), hd=(40, 72, 0), R=('w', -.5, .09, .98), Rh=(-.4, .0, .9), L=('w', .46, .08, .66), Lp=((.1, 0, 1), (0, -1, 0)), Lf='relax'); a.k(2.7, hip=(.01, -.71, .28), ch=(10, 81, -5), hd=(44, 78, 0)); a.k(2.9, hip=(.01, -.745, .29), hr=(2, 87, -2), ch=(10, 88, -5), hd=(52, 80, 0)); a.k(3.2, hip=(.01, -.747, .29)); return a

# ================================================================ yantra: constant speeds, hard stops, a ring after each. One axis at a time
SV = (6.5, .3)
YF = dict(L=(.2, .03, 8), R=(-.2, .03, -8))
YA = dict(Re=(.75, .1, -.7), Le=(.75, .1, -.7), Rw=(0, 0, 0), Lw=(0, 0, 0), Rf='fist', Lf='fist')
YB = dict(hip=(0, -.07, 0), hr=(0, 2, 0), ch=(0, 5, 0), hd=(0, 2, 0), R=('c', .2, -.36, .26), L=('c', .2, -.36, .26), **YA)
def beats(a, seq): # (start, end, changes): each move has its own slot, everything holds between
    for t0, t1, d in seq: a.keys.append((t0, a.keys[-1][1])); a.k(t1, **d)
    if a.keys[-1][0] < a.dur - 1e-6: a.keys.append((a.dur, a.keys[-1][1]))
    return a
def yact(name, dur, **k): return Act(name, dur, lag={g: 0 for g in LAG}, servo=SV, **k)
def shudder(c, t, hits): # the floor answers: a short high ring through the whole frame after each impact
    for t0, k in hits:
        u = np.maximum(t - t0, 0); r = np.where(t >= t0, np.exp(-u * 9) * np.cos(u * 62), 0) * k; c['hip'] = c['hip'] + np.stack([0 * r, .006 * r, 0 * r], -1); c['hdQ'] = qmul(c['hdQ'], ypr(0 * r, 2.2 * r, 1.4 * r)); c['chQ'] = qmul(c['chQ'], ypr(0 * r, 1. * r, .7 * r))
    return c
@yantra
def Yantra_Idle(): # it looks left, looks right, and looks ahead; the chest plate rises and falls by notches
    a = yact('Yantra_Idle', 4.8, loop=True); a.plant(**YF); a.k(0, **YB); beats(a, [(.5, .68, dict(hd=(34, 2, 0))), (.8, .94, dict(ch=(8, 5, 0))), (1.3, 1.42, dict(hd=(34, 12, 0))), (2.0, 2.3, dict(hd=(-36, 12, 0))), (2.4, 2.54, dict(ch=(-8, 5, 0))), (2.9, 3.0, dict(hd=(-36, 2, 0))), (3.6, 3.78, dict(hd=(0, 2, 0))), (3.9, 4.04, dict(ch=(0, 5, 0)))])
    def bellows(c, t): x = np.interp(t % 2.4, [0, .3, .42, .7, .82, 1.5, 2.3, 2.4], [0, 0, .5, .5, 1, 1, 0, 0]); y = spring(np.stack([x, x], -1), 7, .4, True); c['clL'] = c['clL'] + y * [3.5, 0]; c['clR'] = c['clR'] + y * [3.5, 0]; c['chQ'] = qmul(c['chQ'], ypr(0 * x, -2.2 * y[:, 0])); c['hip'] = c['hip'] + np.stack([0 * x, .006 * y[:, 0], 0 * x], -1)
    a.then(bellows); return a
@yantra
def Yantra_Walk(): # four beats a step: lean, lift, swing, drop. The body goes forward in the swing and waits in the rest
    T, d = 2.4, .96; a = yact('Yantra_Walk', T, loop=True, travel=lambda t: d * t / T); h = T / 2; a.plant(L=(.19, -d / 4, 6), R=(-.19, d / 4, -6)); m = lambda q: {**q}; W = lambda t: np.interp(t, [-.3, .0, .42, .8, h + .42, h + .8, T + .3], [-d / 4 + d / 4, .0, .0, d / 2, d / 2, d, d]) # hips in the world
    for n, t0, x, z0 in (('L', 0., .19, -d / 4), ('R', h, -.19, -d / 4 + d / 2)):
        if n == 'R': a.foot('R', 0, z=d / 4); a.foot('R', .05)
        a.foot(n, t0 + .2, z=z0); a.foot(n, t0 + .24, z=z0, heel=14); a.foot(n, t0 + .42, z=z0 + .1, y=.17, heel=4); a.foot(n, t0 + .48, z=z0 + .1, y=.17, heel=0); a.foot(n, t0 + .8, z=z0 + d, y=.17); a.foot(n, t0 + .84, z=z0 + d, y=.17); a.foot(n, t0 + .94, z=z0 + d, y=0)
    a.foot('L', T, z=-d / 4 + d); a.feet['R'] = [k for k in a.feet['R'] if k[0] < T - 1e-6]; a.foot('R', T, z=d / 4 + d, y=0, heel=0)
    a.k(0, **YB); beats(a, [(.02, .2, dict(hip=(-.085, -.085, 0), hr=(0, 2, 2), ch=(0, 5, -1))), (.24, .42, dict(hr=(-6, 2, 5), R=('c', .2, -.36, .1), L=('c', .2, -.34, .38))), (.48, .8, dict(hr=(6, 2, 4), ch=(-7, 5, -1), R=('c', .2, -.34, .38), L=('c', .2, -.36, .1))), (.84, .94, dict(hip=(-.02, -.11, 0), hr=(4, 4, 0)))]); k0 = [k for k in a.keys]
    a.keys = [k for k in a.keys if k[0] < h]; beats(a, [(h + .02, h + .2, dict(hip=(.085, -.085, 0), hr=(0, 2, -2), ch=(0, 5, 1))), (h + .24, h + .42, dict(hr=(6, 2, -5), L=('c', .2, -.36, .1), R=('c', .2, -.34, .38))), (h + .48, h + .8, dict(hr=(-6, 2, -4), ch=(7, 5, 1), L=('c', .2, -.34, .38), R=('c', .2, -.36, .1))), (h + .84, h + .94, dict(hip=(.02, -.11, 0), hr=(-4, 4, 0)))]); a.keys = [(t, p) for t, p in a.keys if t < T - 1e-6]; a.keys[0] = (0., a.keys[-1][1]); a.keys.append((T, a.keys[-1][1]))
    def go_(c, t): z = W(t); x = spring(np.stack([z - d * t / T] * 2, -1), 6.5, .35, True)[:, 0]; c['hip'] = c['hip'] + np.stack([0 * t, 0 * t, x + d * t / T], -1); k = np.zeros(len(t)); [k.__iadd__(np.where(t >= q, np.exp(-(t - q) * 9) * np.cos((t - q) * 62), 0)) for q in (.94, h + .94)]; c['hdQ'] = qmul(c['hdQ'], ypr(0 * t, 1.6 * k, 0 * t)); c['hip'] = c['hip'] + np.stack([0 * t, .004 * k, 0 * t], -1); close_seam(c, d)
    a.then(go_); return a
def close_seam(c, d, n=5): # last frames lean into the first
    for k in c:
        if k in ('fpL', 'fpR'): continue
        e = c[k][0] - c[k][-1] + (np.array([0, 0, d]) if k == 'hip' else 0)
        if k in QK and np.sum(c[k][0] * c[k][-1]) < 0: e = -c[k][0] - c[k][-1]
        u = smooth(np.clip((np.arange(len(c[k])) - (len(c[k]) - 1 - n)) / n, 0, 1))[:, None]; c[k] = c[k] + u * e
        if k in QK or k[:2] in ('ad', 'ae', 'kn'): c[k] = nrm(c[k])
@yantra
def Yantra_Stomp(): # the right knee goes up in three notches, waits, and the weight is let go
    a = yact('Yantra_Stomp', 2.6); a.plant(**YF); a.foot('R', .3)
    for t, y, z, hl in ((.42, .2, .06, 6), (.54, .2, .06, 6), (.66, .38, .14, 4), (.78, .38, .14, 4), (.92, .56, .22, 0), (1.14, .56, .22, 0), (1.22, .0, .2, 0), (1.9, .0, .2, 0), (2.02, .1, .12, 0), (2.16, .0, .03, 0)): a.foot('R', t, y=y, z=z, heel=hl)
    a.k(0, **YB); beats(a, [(.06, .24, dict(hip=(.1, -.09, 0), hr=(0, 2, -4), ch=(0, 4, 3))), (.3, .42, dict(hip=(.11, -.06, -.02), R=('c', .3, -.26, .2), L=('c', .3, -.26, .2))), (.54, .66, dict(hip=(.115, -.05, -.03), ch=(0, 0, 3), R=('c', .34, -.14, .2), L=('c', .34, -.14, .2))), (.78, .92, dict(hip=(.12, -.03, -.05), ch=(0, -7, 3), hd=(0, 14, 0), R=('c', .36, .0, .2), L=('c', .36, .0, .2))), (1.13, 1.22, dict(hip=(-.05, -.24, .1), hr=(0, 12, 2), ch=(0, 26, 0), hd=(0, 22, 0), R=('c', .3, -.4, .1), L=('c', .3, -.4, .1)))
        , (1.55, 1.75, dict(hip=(.06, -.14, .04), hr=(0, 6, -2), ch=(0, 14, 1), hd=(0, 8, 0))), (1.9, 2.16, dict(hip=(0, -.07, 0), hr=(0, 2, 0), ch=(0, 5, 0), hd=(0, 2, 0))), (2.24, 2.4, dict(R=('c', .2, -.36, .26), L=('c', .2, -.36, .26)))]); a.then(lambda c, t: shudder(c, t, [(1.23, 2.2), (2.17, .5)])); return a
@yantra
def Yantra_Chop(): # the right arm is cranked up like a counterweight, the trunk turns under it, the pin is pulled
    a = yact('Yantra_Chop', 2.8); a.plant(**YF); a.step('L', .3, .7, (.22, .3, 8), h=.08, peel=0, strike=0); a.step('L', 1.95, 2.3, (.2, .03, 8), h=.06, peel=0, strike=0)
    a.k(0, **YB); beats(a, [(.1, .28, dict(ch=(-18, 5, 0), R=('c', .3, -.1, .36))), (.3, .7, dict(hip=(.0, -.09, .1))), (.4, .54, dict(ch=(-34, 2, 0), R=('c', .34, .22, .26), Re=(.9, -.2, -.2))), (.68, .84, dict(ch=(-46, -4, 0), R=('c', .12, .5, -.04), Re=(.9, .2, .3), L=('c', .14, -.16, .46))), (1.14, 1.25, dict(hip=(.02, -.3, .2), hr=(8, 16, 0), ch=(16, 46, 0), hd=(0, 24, 0), R=('c', .0, -.16, .55), Re=(.8, -.5, .2), L=('c', .3, -.34, -.1)))
        , (1.55, 1.75, dict(ch=(8, 34, 0), R=('c', .04, -.1, .52))), (1.85, 2.15, dict(hip=(0, -.1, .06), hr=(0, 4, 0), ch=(0, 10, 0), hd=(0, 4, 0), R=('c', .2, -.3, .36), Re=(.75, .1, -.7))), (2.25, 2.45, {k: YB[k] for k in ('hip', 'hr', 'ch', 'hd', 'R', 'L')})]); a.then(lambda c, t: shudder(c, t, [(1.26, 1.8), (.7, .4)])); return a
@yantra
def Yantra_Spin(): # arms lock out, one foot becomes the axle, a full turn at one speed, and a stop that everything overshoots
    a = yact('Yantra_Spin', 2.9); a.plant(**YF); a.foot('R', .7); a.foot('R', .84, y=.1, z=-.06, x=-.24); a.foot('R', .98); a.foot('R', 1.86, y=.1); a.foot('R', 1.94, y=0); a.foot('R', 2.3); a.foot('R', 2.4, y=.05); a.foot('R', 2.5, x=-.2, z=.03, y=0)
    a.k(0, **YB); beats(a, [(.1, .26, dict(ch=(0, 0, 0), R=('c', .46, -.1, .12), L=('c', .46, -.1, .12), Re=(.3, -.2, -.9), Le=(.3, -.2, -.9))), (.38, .54, dict(R=('c', .54, .03, .0), L=('c', .54, .03, .0), Rf='flat', Lf='flat', Rw=(0, 0, 0), Lw=(0, 0, 0))), (.6, .78, dict(hip=(.1, -.1, 0), hr=(-16, 3, -3), ch=(-40, 5, 0), hd=(0, 4, 0))), (1.0, 1.1, dict(hr=(0, 5, -3), ch=(12, 8, -4), hd=(8, 6, 0))), (1.86, 1.96, dict(hip=(.03, -.12, 0), hr=(0, 3, 0), ch=(10, 6, 0))), (2.1, 2.24, dict(ch=(0, 5, 0), hd=(0, 2, 0))), (2.3, 2.5, dict(hip=(0, -.07, 0))), (2.4, 2.56, dict(R=('c', .4, -.2, .2), L=('c', .4, -.2, .2))), (2.62, 2.76, {k: YB[k] for k in ('hr', 'ch', 'R', 'L', 'Re', 'Le', 'Rf', 'Lf')})])
    def spin(c, t): # all of it turns about the left foot
        y = spring(np.stack([np.interp(t, [0, 1.0, 1.08, 1.88, 1.93, 3], [0, 0, 14, 352, 360, 360])] * 2, -1), 5.5, .38)[:, 0]; q = ypr(y); o = np.array([.1, 0, .0]) * [1, 0, 1]
        for k in ('hip', 'fpL', 'fpR'): c[k] = rot(q, c[k] - o) + o
        for k in ('knL', 'knR'): c[k] = rot(q, c[k])
        for k in WORLDQ: c[k] = qalign(qmul(q, c[k]))
        return shudder(c, t, [(1.95, 1.2)])
    a.then(spin); return a
@yantra
def Yantra_Kneel(): # power down, in order: left foot out, right knee, fist, head. Held at the end
    a = yact('Yantra_Kneel', 2.8); a.plant(**YF); a.step('L', .1, .42, (.2, .34, 6), h=.08, peel=0, strike=0); a.foot('R', .5); a.foot('R', .8, heel=40, z=-.1); a.foot('R', 1.1, heel=72, z=-.36, x=-.16); a.foot('R', 2.8)
    a.k(0, **YB); beats(a, [(.1, .42, dict(hip=(0, -.1, .08))), (.5, .78, dict(hip=(0, -.28, .06), hr=(0, 6, 0), ch=(0, 12, 0))), (.86, 1.12, dict(hip=(0, -.46, .02), hr=(0, 4, 0), ch=(0, 16, 0))), (1.3, 1.56, dict(ch=(10, 46, 4), hr=(2, 14, 2), R=('w', -.24, .14, .42), Re=(.7, .2, -.6), L=('w', .24, .66, .42), Le=(.8, .1, -.5))), (1.72, 1.86, dict(hd=(0, 30, 0))), (1.98, 2.14, dict(hd=(0, 56, 0)))]); a.then(lambda c, t: shudder(c, t, [(.43, .5), (1.13, 1.5), (1.57, 1.1)])); return a
