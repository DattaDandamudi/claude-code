"""Bodies and poses for bodies.py. Targets are MPFB target paths, poses are ordered steps (see bodies.pose_rig). Left of the figure is +x."""
both = lambda *t: {f'{a}/{s}-{b}': w for a, b, w in t for s in 'lr'}
CALM = {'nose/nose-width1-decr': .5, 'nose/nose-width2-decr': .5, 'nose/nose-width3-decr': .7, 'nose/nose-point-width-decr': .7, 'nose/nose-nostrils-width-decr': .5, 'nose/nose-volume-decr': .3, 'nose/nose-greek-incr': .4, 'mouth/mouth-lowerlip-volume-incr': .7, 'mouth/mouth-upperlip-volume-incr': .5, 'mouth/mouth-angles-up': .6, 'mouth/mouth-cupidsbow-incr': .5, 'mouth/mouth-scale-horiz-incr': .2, 'chin/chin-prominent-incr': .2, **both(('eyes', 'eye-scale-incr', .9))}  # the serene temple face
SPECS = {
    # door guardian: triple bend, weight on his right leg, left hand on the mace, right hand raised in warning
    'dvarapala': dict(macro=dict(age=.45, muscle=.62, weight=.52, proportions=.9, height=.6), targets={'torso/torso-vshape-incr': .5, 'torso/measure-waist-circ-decr': .35, 'stomach/stomach-tone-decr': .8, 'head/head-round': .5, **CALM, **{f'expression/units/caucasian/eye-{s}-closure': .45 for s in ('left', 'right')}},
        pose=[('root', 'rot', 'z', -8), ('spine05', 'rot', 'z', 6), ('spine04', 'rot', 'z', 5), ('spine03', 'rot', 'z', 4), ('spine02', 'rot', 'z', 3), ('neck01', 'rot', 'z', -5), ('neck02', 'rot', 'z', -5), ('head', 'rot', 'z', -4), ('head', 'rot', 'y', 8),
              ('upperleg01.R', 'aim', (.10, -1, .02)), ('lowerleg01.R', 'aim', (.05, -1, -.05)), ('foot.R', 'rot', 'y', -28),
              ('upperleg01.L', 'aim', (.30, -.93, .22)), ('lowerleg01.L', 'aim', (-.02, -.96, -.26)), ('foot.L', 'rot', 'y', 40),
              ('clavicle.L', 'rot', 'z', 4), ('upperarm01.L', 'aim', (.62, -.76, .05)), ('lowerarm01.L', 'aim', (.22, -.62, .75)), ('wrist.L', 'aim', (.05, -.35, .93)), ('fist.L', 40, 45, 30, 20),
              ('upperarm01.R', 'aim', (-.62, -.74, .10)), ('upperarm01.R', 'twist', 0), ('lowerarm01.R', 'aim', (-.28, .82, .50)), ('wrist.R', 'aim', (-.05, .97, .20))]),
    'rishi': dict(macro=dict(age=.93, muscle=.38, weight=.12, proportions=.6, height=.55), targets={'stomach/stomach-tone-incr': .3, 'head/head-fat-decr': .6, 'neck/neck-scale-horiz-decr': .2, 'nose/nose-hump-incr': .5, 'nose/nose-scale-vert-incr': .3, **both(('cheek', 'cheek-volume-decr', .7), ('cheek', 'cheek-bones-incr', .5)), **{f'expression/units/caucasian/eye-{s}-closure': 1. for s in ('left', 'right')}},
        pose=[('spine03', 'rot', 'x', 4), ('spine01', 'rot', 'x', 3), ('head', 'rot', 'x', 8),
              ('upperleg01.L', 'aim', (.86, -.06, .50)), ('upperleg01.L', 'twist', -35), ('lowerleg01.L', 'aim', (-.92, .03, .38)), ('foot.L', 'aim', (-.80, -.10, .58)),
              ('upperleg01.R', 'aim', (-.86, -.06, .50)), ('upperleg01.R', 'twist', 35), ('lowerleg01.R', 'aim', (.90, .20, .22)), ('foot.R', 'aim', (.90, .05, .42)),
              ('upperarm01.L', 'aim', (.34, -.93, .12)), ('lowerarm01.L', 'aim', (-.52, -.42, .74)), ('wrist.L', 'aim', (-.90, -.10, .35)), ('wrist.L', 'twist', 60),
              ('upperarm01.R', 'aim', (-.34, -.93, .12)), ('lowerarm01.R', 'aim', (.52, -.40, .76)), ('wrist.R', 'aim', (.90, -.10, .35)), ('wrist.R', 'twist', -60), ('fist.L', 12, 14, 8, 5), ('fist.R', 12, 14, 8, 5)]),
    'indra': dict(macro=dict(age=.42, muscle=.55, weight=.52, proportions=.95, height=.6), targets={'torso/torso-vshape-incr': .5, 'torso/measure-waist-circ-decr': .4, 'stomach/stomach-tone-decr': .8, 'head/head-oval': .5, **CALM, **{f'expression/units/caucasian/eye-{s}-closure': .4 for s in ('left', 'right')}},
        pose=[('spine04', 'rot', 'z', 3), ('spine02', 'rot', 'z', 3), ('neck01', 'rot', 'z', -5), ('head', 'rot', 'z', -4), ('head', 'rot', 'y', 10),
              ('upperleg01.R', 'aim', (-.80, -.10, .60)), ('upperleg01.R', 'twist', 25), ('lowerleg01.R', 'aim', (.72, -.42, .55)), ('foot.R', 'aim', (.6, -.35, .7)),
              ('upperleg01.L', 'aim', (.58, -.22, .78)), ('lowerleg01.L', 'aim', (.10, -.99, .05)), ('foot.L', 'rot', 'y', 25), ('foot.L', 'rot', 'x', 25),
              ('upperarm01.R', 'aim', (-.93, -.22, .30)), ('lowerarm01.R', 'aim', (-.20, .92, .34)), ('wrist.R', 'aim', (.05, .95, .30)), ('fist.R', 70, 80, 50, 40),
              ('upperarm01.L', 'aim', (.55, -.80, .22)), ('lowerarm01.L', 'aim', (.48, -.05, .87)), ('fist.L', 70, 80, 50, 40)]),
    'tvashtr': dict(macro=dict(age=.88, muscle=.65, weight=.60, proportions=.5, height=.6), targets={'nose/nose-hump-incr': .6, 'nose/nose-scale-horiz-incr': .35, 'nose/nose-scale-vert-incr': .4, 'nose/nose-volume-incr': .3, 'head/head-square': .3, 'forehead/forehead-trans-forward': .3, **both(('cheek', 'cheek-bones-incr', .6), ('cheek', 'cheek-volume-decr', .3), ('eyes', 'eye-bag-incr', .8), ('eyes', 'eye-eyefold-down', .4)),
        **{f'expression/units/caucasian/{k}': w for k, w in (('eye-left-closure', 1.), ('eye-right-closure', 1.), ('eyebrows-left-inner-up', .55), ('eyebrows-right-inner-up', .55), ('eyebrows-left-down', .25), ('eyebrows-right-down', .25), ('mouth-depression', .45))}}, pose=[('head', 'rot', 'x', 4)]),
}
