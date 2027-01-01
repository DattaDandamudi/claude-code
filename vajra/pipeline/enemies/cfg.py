"""Shared paths, and who the drought-born are."""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
S = os.environ.get('ENEMY_SCRATCH', '/tmp/claude-0/s/735038816255/scratchpad/enemies/art')
UAL = '/opt/tools/ual/glTF/AnimationLibrary_Godot_Standard.gltf'
TD = '/root/.config/blender/4.5/extensions/user_default/mpfb/data/targets/'
os.makedirs(S, exist_ok=True); os.makedirs(S + '/r', exist_ok=True)
if HERE not in sys.path: sys.path.insert(0, HERE)
both = lambda d: {f'{a}/{s}-{b}': w for (a, b), w in d.items() for s in 'lr'}
RACE = {'asian': .33, 'caucasian': .34, 'african': .33}
BODY = {
    # starved: what is left when the water is gone
    'husk': dict(height=1.74, macro=dict(gender=1., age=.66, muscle=.16, weight=.0, proportions=.55, height=.62, cupsize=.3, firmness=.5, race=RACE),
        targets={'stomach/stomach-tone-incr': .5, 'stomach/stomach-pregnant-decr': .45, 'head/head-fat-decr': 1., 'head/head-oval': .4, 'neck/neck-scale-horiz-decr': .5, 'neck/neck-scale-depth-decr': .2, 'torso/measure-waist-circ-decr': .35, 'torso/torso-scale-depth-decr': .25, 'buttocks/buttocks-volume-decr': 1.,
                 'torso/torso-muscle-pectoral-decr': 1., 'hip/hip-scale-horiz-decr': .25, 'forehead/forehead-trans-forward': .2, 'nose/nose-volume-decr': .5, 'nose/nose-hump-incr': .5, 'nose/nose-scale-horiz-decr': .2, 'genitals/penis-length-decr': 1.,
                 'expression/units/caucasian/mouth-open': .55, 'expression/units/caucasian/eyebrows-left-inner-up': .9, 'expression/units/caucasian/eyebrows-right-inner-up': .9, 'expression/units/caucasian/mouth-depression': .4, 'legs/measure-thigh-circ-decr': 1., 'legs/measure-calf-circ-decr': .6, 'arms/measure-upperarm-circ-decr': .4,
                 **both({('cheek', 'cheek-volume-decr'): .7, ('cheek', 'cheek-inner-decr'): .25, ('cheek', 'cheek-bones-incr'): .9, ('arms', 'upperarm-fat-decr'): .8, ('arms', 'lowerarm-fat-decr'): .8, ('arms', 'upperarm-muscle-decr'): .3, ('arms', 'lowerarm-muscle-decr'): .4, ('legs', 'upperleg-fat-decr'): .8, ('legs', 'lowerleg-fat-decr'): .8,
                         ('legs', 'upperleg-muscle-decr'): .8, ('legs', 'lowerleg-muscle-decr'): .5, ('hands', 'hand-fingers-length-incr'): .5, ('arms', 'upperarm-shoulder-muscle-decr'): .8})}),
    'brute': dict(height=1.76, macro=dict(gender=1., age=.6, muscle=1., weight=.62, proportions=.3, height=.5, cupsize=.3, firmness=.5, race=RACE),
        targets={'neck/neck-scale-horiz-incr': .8, 'neck/neck-scale-depth-incr': .6, 'torso/torso-scale-depth-incr': .7, 'torso/torso-vshape-incr': .6, 'torso/measure-shoulder-dist-incr': .8, 'torso/torso-muscle-pectoral-incr': .6, 'torso/torso-muscle-dorsi-incr': .8, 'head/head-fat-decr': .5, 'forehead/forehead-trans-forward': .6, 'genitals/penis-length-decr': 1.,
                 'head/head-square': .6, 'expression/units/caucasian/mouth-open': .3, 'expression/units/caucasian/eyebrows-left-down': .8, 'expression/units/caucasian/eyebrows-right-down': .8, 'expression/units/caucasian/mouth-depression': .6,
                 **both({('arms', 'upperarm-shoulder-muscle-incr'): 1., ('arms', 'upperarm-muscle-incr'): .8, ('arms', 'lowerarm-muscle-incr'): 1., ('legs', 'lowerleg-muscle-incr'): .6, ('legs', 'upperleg-muscle-incr'): .4})}),
}
# UAL joint -> MakeHuman "game_engine" bone whose head is that joint
JOINT = {'DEF-hips': 'pelvis', 'DEF-spine.001': 'spine_01', 'DEF-spine.002': 'spine_02', 'DEF-spine.003': 'spine_03', 'DEF-neck': 'neck_01', 'DEF-head': 'head'}
for s in 'LR':
    l = s.lower()
    JOINT.update({f'DEF-shoulder.{s}': f'clavicle_{l}', f'DEF-upper_arm.{s}': f'upperarm_{l}', f'DEF-forearm.{s}': f'lowerarm_{l}', f'DEF-hand.{s}': f'hand_{l}', f'DEF-thigh.{s}': f'thigh_{l}', f'DEF-shin.{s}': f'calf_{l}', f'DEF-foot.{s}': f'foot_{l}', f'DEF-toe.{s}': f'ball_{l}'})
    for f, g in (('f_index', 'index'), ('f_middle', 'middle'), ('f_ring', 'ring'), ('f_pinky', 'pinky'), ('thumb', 'thumb')):
        for i in (1, 2, 3): JOINT[f'DEF-{f}.0{i}.{s}'] = f'{g}_0{i}_{l}'
