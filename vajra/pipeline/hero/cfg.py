"""Shared paths and helpers for the hero pipeline. Blender side and plain Python side both import this."""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
S = os.environ.get('HERO_SCRATCH', '/tmp/claude-0/s/735038816255/scratchpad/hero')
MH = os.path.join(S, 'mh')            # /opt/tools/mhassets.zip unpacked here (CC0 MakeHuman system assets)
UAL = '/opt/tools/ual/glTF/AnimationLibrary_Godot_Standard.gltf'
os.makedirs(S, exist_ok=True); os.makedirs(os.path.join(S, 'r'), exist_ok=True)
if HERE not in sys.path: sys.path.insert(0, HERE)

# ---- who she is. MakeHuman macro + detail targets ------------------------------------------------------------------
MACRO = {'gender': 0.0, 'age': 0.52, 'muscle': 0.66, 'weight': 0.44, 'proportions': 0.74, 'height': 0.60, 'cupsize': 0.36, 'firmness': 0.72,
         'race': {'asian': 0.22, 'caucasian': 0.60, 'african': 0.18}}
# name -> weight. 'x-' expands to l- and r-
DETAIL = {
    # face: long oval, strong straight nose with a slight bridge, full brow, deep-set large eyes, full lips
    'head/head-oval': 0.5, 'head/head-fat-decr': 0.35, 'head/head-scale-horiz-decr': 0.16, 'head/head-invertedtriangular': 0.16,
    'cheek/x-cheek-bones-incr': 0.35, 'cheek/x-cheek-volume-decr': 0.20, 'cheek/x-cheek-inner-decr': 0.10,
    'chin/chin-width-decr': 0.35, 'chin/chin-triangle': 0.15, 'chin/chin-prominent-incr': 0.15, 'chin/chin-jaw-drop-decr': 0.10, 'chin/chin-bones-decr': 0.1,
    'nose/nose-hump-incr': 0.22, 'nose/nose-scale-depth-incr': 0.22, 'nose/nose-width1-decr': 0.3, 'nose/nose-scale-horiz-decr': 0.10, 'nose/nose-width2-decr': 0.12, 'nose/nose-point-down': 0.12, 'nose/nose-scale-vert-incr': 0.10,
    'nose/nose-nostrils-width-incr': 0.08, 'nose/nose-point-width-decr': 0.15,
    'eyes/x-eye-scale-incr': 0.30, 'eyes/x-eye-corner2-up': 0.20, 'eyes/x-eye-eyefold-up': 0.15, 'eyes/x-eye-push2-in': 0.10, 'eyes/x-eye-height2-incr': 0.0,
    'eyebrows/eyebrows-trans-down': 0.25, 'eyebrows/eyebrows-trans-forward': 0.20, 'eyebrows/eyebrows-angle-up': 0.12,
    'mouth/mouth-scale-horiz-incr': 0.08, 'mouth/mouth-lowerlip-volume-incr': 0.25, 'mouth/mouth-upperlip-volume-incr': 0.18, 'mouth/mouth-cupidsbow-incr': 0.25, 'mouth/mouth-lowerlip-height-incr': 0.10,
    'neck/neck-scale-horiz-decr': 0.12, 'neck/neck-scale-vert-incr': 0.15,
    'ears/x-ear-scale-decr': 0.15, 'ears/x-ear-wing-decr': 0.35,
    # body: lean, long-limbed, trained
    'stomach/stomach-tone-incr': 0.35, 'torso/torso-vshape-incr': 0.20, 'torso/measure-shoulder-dist-incr': 0.18, 'torso/measure-waist-circ-decr': 0.10, 'buttocks/buttocks-volume-decr': 0.15,
    'arms/x-upperarm-shoulder-muscle-incr': 0.30, 'arms/x-upperarm-muscle-incr': 0.20, 'arms/x-lowerarm-muscle-incr': 0.18, 'legs/x-lowerleg-muscle-incr': 0.25, 'legs/x-upperleg-muscle-incr': 0.2,
    'hands/x-hand-fingers-length-incr': 0.10, 'legs/upperlegs-height-incr': 0.30, 'legs/lowerlegs-height-incr': 0.35, 'hip/hip-scale-horiz-decr': 0.22, 'legs/x-upperleg-fat-decr': 0.30, 'arms/x-upperarm-fat-decr': 0.15,
}
HEIGHT = 1.68

# UAL joint -> MakeHuman "game_engine" bone whose head is that joint
JOINT = {'DEF-hips': 'pelvis', 'DEF-spine.001': 'spine_01', 'DEF-spine.002': 'spine_02', 'DEF-spine.003': 'spine_03', 'DEF-neck': 'neck_01', 'DEF-head': 'head'}
for s in 'LR':
    l = s.lower()
    JOINT.update({f'DEF-shoulder.{s}': f'clavicle_{l}', f'DEF-upper_arm.{s}': f'upperarm_{l}', f'DEF-forearm.{s}': f'lowerarm_{l}', f'DEF-hand.{s}': f'hand_{l}',
                  f'DEF-thigh.{s}': f'thigh_{l}', f'DEF-shin.{s}': f'calf_{l}', f'DEF-foot.{s}': f'foot_{l}', f'DEF-toe.{s}': f'ball_{l}'})
    for f, g in (('f_index', 'index'), ('f_middle', 'middle'), ('f_ring', 'ring'), ('f_pinky', 'pinky'), ('thumb', 'thumb')):
        for i in (1, 2, 3): JOINT[f'DEF-{f}.0{i}.{s}'] = f'{g}_0{i}_{l}'
