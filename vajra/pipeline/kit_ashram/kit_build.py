"""Build the hermitage pieces, one raw GLB each.   bl.sh kit_build.py -- workdir outdir [piece,piece]   (glb.py out.glb a.glb b.glb ... merges them)"""
import sys, os, time, traceback
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from geo import *
import bl, parts, huts, props
from kitout import Kit
argv = sys.argv[sys.argv.index('--') + 1:]
WORK, OUT = argv[0], argv[1]
only = argv[2].split(',') if len(argv) > 2 else None
t0 = time.time()


def log(*a):
    print(f'[{time.time() - t0:6.1f}s]', *a, flush=True)


bl.reset()
ALL = dict(hut_a=huts.hut_a, hut_b=huts.hut_b, yajna_kunda=props.yajna_kunda, dadhichi_seat=props.dadhichi_seat, lean_to=huts.lean_to, fence_3=huts.fence_3, gate_bamboo=huts.gate_bamboo)
import props2
for n in ('well', 'pots_a', 'pots_b', 'baskets', 'cot', 'firewood', 'manuscripts', 'water_trough_dry', 'bone_stand', 'bell_tree_frame', 'boat_wreck', 'deer_bones', 'cart'):
    f = getattr(props, n, None)
    if f is None:

        f = getattr(props2, n)
    ALL[n] = f
ALL['bell_hang_a'] = lambda: props.bell_hang('bell_hang_a', 0.9, 0.15, 91)
ALL['bell_hang_b'] = lambda: props.bell_hang('bell_hang_b', 1.6, 0.10, 92)
ALL['bell_hang_c'] = lambda: props.bell_hang('bell_hang_c', 2.4, 0.19, 93)
os.makedirs(OUT, exist_ok=True)
T = WORK + '/tex'


def flat(c, r, m=0.0, **kw):
    return dict(pbrMetallicRoughness=dict(baseColorFactor=[*c, 1], metallicFactor=m, roughnessFactor=r), **kw)


def tex(col, r, nrm=None, **vj):
    d = dict(pbrMetallicRoughness=dict(baseColorFactor=[1, 1, 1, 1], metallicFactor=0, roughnessFactor=r, baseColorTexture=col))
    if nrm:
        d['normalTexture'] = nrm
    return d


D = {'rope': tex('rope_col', 0.95, 'rope_nrm'), 'bamboo': tex('bamboo_col', 0.62, 'bamboo_nrm'), 'deerskin': tex('deerskin_col', 0.9, 'deerskin_nrm'), 'palmleaf': tex('palmleaf_col', 0.7), 'cane': tex('cane_col', 0.7),
     'ash': flat((0.36, 0.345, 0.33), 1.0), 'charcoal': flat((0.022, 0.020, 0.019), 0.85), 'leaf_dry': flat((0.155, 0.095, 0.042), 0.8, doubleSided=True),
     'M_plaster_lime': flat((0.50, 0.43, 0.34), 0.92), 'M_thatch': flat((0.32, 0.25, 0.14), 0.95), 'M_wood_old': flat((0.16, 0.11, 0.075), 0.82), 'M_terracotta': flat((0.40, 0.17, 0.09), 0.85), 'M_cloth_cotton': flat((0.60, 0.33, 0.10), 0.95),
     'M_sandstone_buff': flat((0.45, 0.35, 0.24), 0.9), 'M_bark_banyan': flat((0.20, 0.165, 0.13), 0.92), 'M_rock_scree': flat((0.32, 0.28, 0.23), 0.9), 'M_cracked_mud': flat((0.30, 0.23, 0.16), 0.95), 'M_bone': flat((0.58, 0.50, 0.38), 0.6),
     'M_bronze_aged': flat((0.35, 0.25, 0.12), 0.42, 1.0), 'M_brass': flat((0.60, 0.42, 0.16), 0.35, 1.0), 'M_copper': flat((0.55, 0.27, 0.16), 0.4, 1.0), 'M_iron': flat((0.13, 0.10, 0.085), 0.7, 0.7)}
for k, v in D.items():
    if not k.startswith('M_'):
        v['extras'] = dict(vj=dict(kit=True, macro=0.12, detail=0.1))      # options for G.mat.patch
bad = []
for n, f in ALL.items():
    if only and n not in only:
        continue
    try:
        p = f(); p.name = n
        log(n, 'modelled', [tris(p.lod[l]) for l in sorted(p.lod)])
        K = Kit(WORK); K.add(p)
        for k in ('rope_col', 'rope_nrm', 'bamboo_col', 'bamboo_nrm', 'deerskin_col', 'deerskin_nrm', 'palmleaf_col', 'cane_col'):
            K.image(k, f'{T}/{k}.webp', 'image/webp')
        for k, v in D.items():
            K.matdef(k, v)
        K.write(f'{OUT}/{n}.glb', log)
    except Exception:
        traceback.print_exc(); bad.append(n)
log('done; failed:', bad)
