"""tools/bl.sh pipeline/enemies/body.py -- husk brute : MakeHuman (CC0) base meshes through MPFB -> S/<n>.base.npz in metres, Y up, facing +Z: v, quads f, joints and weights of the game_engine rig."""
import bpy, sys, os, json, gzip; import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from cfg import *
from bl_ext.user_default.mpfb.services.humanservice import HumanService
from bl_ext.user_default.mpfb.services.locationservice import LocationService
def target(n, nv):
    p = TD + n + '.target.gz'; d = np.zeros((nv, 3))
    if not os.path.exists(p): print('NO TARGET', n); return d
    for l in gzip.open(p, 'rt'):
        q = l.split()
        if len(q) == 4 and q[0][0] != '#': d[int(q[0])] = [float(x) for x in q[1:]]
    return d
for name in sys.argv[sys.argv.index('--') + 1:]:
    B = BODY[name]
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    bm = HumanService.create_human(mask_helpers=False, detailed_helpers=True, extra_vertex_groups=True, feet_on_ground=False, scale=0.1, macro_detail_dict=B['macro'])
    dg = bpy.context.evaluated_depsgraph_get(); e = bm.evaluated_get(dg).to_mesh(); a = np.empty(len(e.vertices) * 3, 'f4'); e.vertices.foreach_get('co', a); a = a.reshape(-1, 3).astype('f8'); mh = np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1) * 10
    for n, w in B['targets'].items(): mh = mh + w * target(n, len(mh))
    m = bm.data; lv = np.empty(len(m.loops), 'i4'); m.loops.foreach_get('vertex_index', lv); F = lv.reshape(-1, 4); G = {}; gi = {g.index: g.name for g in bm.vertex_groups}
    for v in m.vertices:
        for g in v.groups:
            if g.weight > .5: G.setdefault(gi[g.group], []).append(v.index)
    body = np.array(G['body']); lo = mh[body][:, 1].min(); k = B['height'] / np.ptp(mh[body][:, 1]); mh = (mh - [0, lo, 0]) * k; R = os.path.join(LocationService.get_mpfb_data('rigs'), 'standard'); W = json.load(open(f'{R}/weights.game_engine.json')); W = W.get('weights', W); J = json.load(open(f'{R}/rig.game_engine.json')); J = J.get('bones', J); names = sorted(J); w = np.zeros((len(mh), len(names)), 'f4')
    for n, l in W.items():
        if n in J:
            for i, x in l: w[i, names.index(n)] = x
    pt = lambda e: mh[G[e['cube_name']] if e['strategy'] == 'CUBE' else [e['vertex_index']] if e['strategy'] == 'VERTEX' else e['vertex_indices']].mean(0)
    keep = np.zeros(len(mh), bool); keep[body] = True; fk = keep[F].all(1)
    np.savez(f'{S}/{name}.base.npz', v=mh, f=F[fk], body=body, names=np.array(names), w=w, head=np.array([pt(J[n]['head']) for n in names]), tail=np.array([pt(J[n]['tail']) for n in names])); print('BODY', name, len(body), fk.sum(), mh[body].min(0).round(3), mh[body].max(0).round(3))
