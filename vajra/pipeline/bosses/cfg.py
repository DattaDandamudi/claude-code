"""Paths and joints of the two bosses. Joint positions are the ones src/game/boss/*.js was tuned to, in metres, T pose, Y up, facing +Z."""
import os, sys, math, numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
TMP = os.environ.get('BOSS_TMP', '/tmp/claude-0/s/735038816255/scratchpad/bosses/model'); NODE = os.environ.get('BOSS_NODE', f'{TMP}/node')
UAL = '/opt/tools/ual/glTF/AnimationLibrary_Godot_Standard.gltf'
for d in ('vol', 'out', 'r'): os.makedirs(f'{TMP}/{d}', exist_ok=True)
if HERE not in sys.path: sys.path.insert(0, HERE)
J = {
 'yantra': dict(hips=(0, 2.4942, -.136), spine001=(0, 2.8587, -.0435), spine002=(0, 3.1933, 0), spine003=(0, 3.5768, -.0136), neck=(0, 4.0474, -.0299), head=(0, 4.2677, .0136), shoulder=(.0517, 3.9658, .1931), upper_arm=(.7534, 3.9195, -.1768), forearm=(1.5395, 3.9195, -.1904), hand=(2.3365, 3.9195, -.1768),
   thigh=(.351, 2.535, .0027), shin=(.351, 1.447, -.0027), foot=(.351, .2829, -.0979), toe=(.351, .0408, .3074)),
 'shushna': dict(hips=(0, 1.7056, -.093), spine001=(0, 1.9549, -.0298), spine002=(0, 2.1836, 0), spine003=(0, 2.4831, -.0093), neck=(0, 2.8049, -.0205), head=(0, 2.9555, .0093), shoulder=(.0353, 2.7491, .1321), upper_arm=(.3571, 2.7175, -.1209), forearm=(1.1012, 2.7175, -.1302), hand=(1.8426, 2.7175, -.1209),
   thigh=(.1655, 1.7335, .0019), shin=(.1655, .9895, -.0019), foot=(.1655, .1934, -.067), toe=(.1655, .0279, .2102)),
}
HAND = {'yantra': (2.95, 1.25, 2.95), 'shushna': (2.35, 1.0, 3.7)}        # palm scale against the library hand, spread across the palm, finger scale
