"""Writes assets/textures/materials.json: hand-set physical parameters below + average colour, roughness and metalness measured from the built maps.
   python3 pipeline/textures/params.py

Per material:  tile  metres per repeat     size  pixels of col/nrm (arm is half)     avg  linear colour, roughness, metalness (placeholder, ray-traced hits, particles)
  surface      footstep and impact tag: stone gravel dust mud grass moss snow wood cloth leather metal bone clay
  normalScale, roughness   multipliers     color  linear multiplier     uv 'sheet' + topDown + files   trim sheet materials (one normal and ARM map, a colour per stone)
  opts         defaults for render/materials/patch.js; anything passed to G.mat.get() wins"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
from recipes import R
from build import OUT
Image.MAX_IMAGE_PIXELS = None
D = {  # name: (surface, extra, patch options)
 # porosity: how much rain darkens it. dust: how readily it holds dust. puddles only where it is used as a floor.
 'sandstone_buff':   ('stone', {}, dict(macro=.34, detail=.30, porosity=.90, dust=1., puddles=.55, edgeWear=1., dirtColor=[.42, .33, .24])),
 'sandstone_red':    ('stone', {}, dict(macro=.32, detail=.28, porosity=.90, dust=1., puddles=.50, edgeWear=1., dirtColor=[.40, .30, .24])),
 'sandstone_blocks': ('stone', {}, dict(macro=.30, detail=.30, porosity=.90, dust=1., puddles=.40, edgeWear=.9, dirtColor=[.36, .30, .23])),
 'granite_dark':     ('stone', {}, dict(macro=.26, detail=.18, porosity=.55, dust=.8, puddles=.65, edgeWear=.7, dirtColor=[.34, .30, .26])),
 'schist_carved':    ('stone', {}, dict(macro=.24, detail=.16, porosity=.50, dust=.8, puddles=.55, edgeWear=.8, dirtColor=[.36, .32, .26])),
 'gneiss_cliff':     ('stone', dict(triplanar=True), dict(macro=.42, macroScale=.021, detail=.45, porosity=.60, dust=.7, puddles=.2, triplanar=True, antiTile=True)),
 'rock_scree':       ('gravel', {}, dict(macro=.34, detail=.25, porosity=.60, dust=.9, puddles=.4, antiTile=True)),
 'dust_ground':      ('dust', {}, dict(macro=.36, detail=.30, porosity=1., dust=.6, puddles=1., antiTile=True)),
 'cracked_mud':      ('dust', {}, dict(macro=.34, detail=.25, porosity=1., dust=.7, puddles=1., antiTile=True)),
 'river_pebbles':    ('gravel', {}, dict(macro=.24, detail=.12, porosity=.75, dust=.8, puddles=.8, antiTile=True)),
 'dry_grass_ground': ('grass', {}, dict(macro=.36, detail=.15, porosity=.85, dust=.8, puddles=.6, antiTile=True)),
 'moss_ground':      ('moss', {}, dict(macro=.34, detail=.12, porosity=.60, dust=.4, puddles=.5, antiTile=True)),
 'mud_wet':          ('mud', {}, dict(macro=.24, detail=.10, porosity=.35, dust=0., puddles=1., antiTile=True)),
 'snow':             ('snow', {}, dict(macro=.10, detail=.10, porosity=.20, dust=0., snow=0., puddles=0., antiTile=True)),
 'wood_old':         ('wood', {}, dict(macro=.22, detail=.10, porosity=.80, dust=.9, edgeWear=.8, dirtColor=[.34, .28, .22])),
 'bark_banyan':      ('wood', {}, dict(macro=.30, detail=.22, porosity=.80, dust=.8, edgeWear=.4)),
 'thatch':           ('grass', {}, dict(macro=.36, detail=.10, porosity=.70, dust=1., edgeWear=.3)),
 'bone':             ('bone', {}, dict(macro=.10, detail=.08, porosity=.45, dust=.5, edgeWear=.6, dirtColor=[.40, .28, .18], specular=1.1)),
 'serpent_scales':   ('stone', {}, dict(macro=.20, macroScale=.08, detail=.22, porosity=.60, dust=.8, snow=.3, edgeWear=.6)),
 'skin_ash_crack':   ('clay', {}, dict(macro=.12, detail=.18, porosity=1., dust=.3, snow=0., edgeWear=.4)),
 'plaster_lime':     ('stone', {}, dict(macro=.26, detail=.14, porosity=.90, dust=1.1, edgeWear=.8, dirtColor=[.46, .36, .26])),
 'terracotta':       ('clay', {}, dict(macro=.16, detail=.12, porosity=.95, dust=1., edgeWear=.9, dirtColor=[.36, .28, .22])),
 'cloth_cotton':     ('cloth', {}, dict(surface='cloth', sheen=[.045, .045, .042], sheenRoughness=.55, translucency=[1., .92, .8], translucencyAmount=.28, porosity=.9, dust=.6)),
 'cloth_silk':       ('cloth', {}, dict(surface='cloth', sheen=[.16, .155, .145], sheenRoughness=.28, translucency=[1., .92, .8], translucencyAmount=.18, porosity=.7, dust=.3)),
 'leather':          ('leather', {}, dict(macro=.08, detail=.05, porosity=.55, dust=.6, edgeWear=.9, dirtColor=[.35, .28, .22])),
 'bronze_aged':      ('metal', {}, dict(macro=.18, detail=.10, porosity=.25, dust=.7, edgeWear=1.2, dirtColor=[.30, .46, .38])),  # cavities go to verdigris
 'brass':            ('metal', {}, dict(macro=.10, detail=.02, porosity=.10, dust=.6, edgeWear=1., dirtColor=[.26, .22, .16])),
 'gold':             ('metal', {}, dict(macro=.05, detail=0., porosity=.05, dust=.3, edgeWear=.8, dirtColor=[.34, .20, .12])),
 'copper':           ('metal', {}, dict(macro=.10, detail=.02, porosity=.10, dust=.5, edgeWear=1., dirtColor=[.30, .42, .36])),
 'iron':             ('metal', {}, dict(macro=.14, detail=.08, porosity=.35, dust=.6, edgeWear=1.1, dirtColor=[.44, .26, .16])),
}
T = {  # the trim sheet in four stones: shared trim_nrm and trim_arm, one <name>_col each
 'trim_sandstone': ('stone', (.382, .250, .135), .88, 0, dict(macro=.32, detail=.28, porosity=.9, puddles=.2, edgeWear=1.1, dirt=1.1, dirtColor=[.40, .32, .24])),
 'trim_red':       ('stone', (.267, .109, .064), .88, 0, dict(macro=.30, detail=.26, porosity=.9, puddles=.2, edgeWear=1.1, dirt=1.1, dirtColor=[.38, .30, .25])),
 'trim_granite':   ('stone', (.084, .077, .070), .70, 0, dict(macro=.24, detail=.18, porosity=.55, puddles=.3, edgeWear=.8, dirtColor=[.34, .30, .26])),
 'trim_bronze':    ('metal', (.180, .118, .051), .44, 1, dict(macro=.18, detail=.08, porosity=.25, dust=.7, edgeWear=1.4, dirt=1.2, dirtColor=[.30, .46, .38])),
}
F = {  # flat materials without maps that kits use: linear colour, roughness, options
 'slag_molten': ('stone', (.10, .05, .03), .70, dict(emissive='#ff8b30', emissiveIntensity=6, macro=.3, wet=0, dust=0, snow=0)),
 'ghee_oil':    ('mud', (.62, .36, .05), .08, dict(macro=0, detail=0, wet=0, dust=0, snow=0, edgeWear=0)),
 'soot_wick':   ('cloth', (.045, .035, .03), .95, dict(macro=.1, porosity=.9)),
}
def main():
    dst = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../assets/textures'); mats = {}; r = lambda v: [round(float(x), 4) for x in v]
    for n, (surf, extra, o) in D.items():
        c = np.asarray(Image.open(f'{OUT}/{n}_col.png').convert('RGB').reduce(8), np.float32) / 255; a = np.asarray(Image.open(f'{OUT}/{n}_arm.png').convert('RGB').reduce(8), np.float32) / 255
        c = np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4).mean((0, 1)); a = a.mean((0, 1)); ex = {k: v for k, v in extra.items() if k != 'triplanar'}
        mats[n] = dict(tile=R[n][2], size=R[n][1], surface=surf, normalScale=1, roughness=1, avg=dict(col=r(c), rough=round(float(a[1]), 3), metal=round(float(a[2]), 3)), **ex, opts=o)
    have = lambda f: os.path.exists(f'{dst}/{f}.ktx2')
    for n, (surf, mean, rough, metal, o) in T.items():
        own = have(n + '_col'); c = np.array(mean); mul = round(rough / .87, 3)  # trim_arm averages .87
        mats[n] = dict(files=dict(col=n + '_col', nrm='trim_nrm', arm='trim_arm'), uv='sheet', topDown=True, tile=4, size=4096, surface=surf, normalScale=1, roughness=mul, metalness=metal, avg=dict(col=r(c), rough=rough, metal=metal), opts=o); print(n, 'colour map', 'on disk' if own else 'missing (average colour until it ships)')
    for n, (surf, mean, rough, o) in F.items(): mats[n] = dict(files=dict(col=None, nrm=None, arm=None), tile=1, size=1, surface=surf, normalScale=1, roughness=1, avg=dict(col=r(mean), rough=rough, metal=0), opts=o)
    text = ',\n'.join('  ' + json.dumps(k) + ': ' + json.dumps(v, separators=(', ', ': ')) for k, v in mats.items())
    open(f'{dst}/materials.json', 'w').write('{"version": 1, "about": "Generated by pipeline/textures/params.py. Parameters are documented there and in src/render/materials/library.js.", "materials": {\n' + text + '\n}}\n')
    json.load(open(f'{dst}/materials.json')); print(len(mats), 'materials')
if __name__ == '__main__': main()
