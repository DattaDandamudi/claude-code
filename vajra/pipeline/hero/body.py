"""Step 1 (Blender + MPFB). MakeHuman base mesh with Arani's macro shape -> S/base.npz: verts in MakeHuman decimetres (x, y up, z front), quads, uvs, groups, rig weights and rig joint recipes. Everything after this is plain Python (shape.py)."""
import bpy, sys, os, json; import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from cfg import *
from bl_ext.user_default.mpfb.services.humanservice import HumanService
from bl_ext.user_default.mpfb.services.locationservice import LocationService
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
bm = HumanService.create_human(mask_helpers=False, detailed_helpers=True, extra_vertex_groups=True, feet_on_ground=False, scale=0.1, macro_detail_dict=MACRO)
dg = bpy.context.evaluated_depsgraph_get(); e = bm.evaluated_get(dg).to_mesh(); a = np.empty(len(e.vertices) * 3, 'f4'); e.vertices.foreach_get('co', a); a = a.reshape(-1, 3).astype('f8'); out = {'mh': np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1) * 10}
m = bm.data; nl = len(m.loops); lv = np.empty(nl, 'i4'); m.loops.foreach_get('vertex_index', lv); uv = np.empty(nl * 2, 'f4'); m.uv_layers[0].data.foreach_get('uv', uv); assert all(p.loop_total == 4 for p in m.polygons); out['f'] = lv.reshape(-1, 4); out['uv'] = uv.reshape(-1, 4, 2)
groups = {}; gi = {g.index: g.name for g in bm.vertex_groups}
for v in m.vertices:
    for g in v.groups:
        if g.weight > .5: groups.setdefault(gi[g.group], []).append(v.index)
json.dump(groups, open(S + '/groups.json', 'w')); R = os.path.join(LocationService.get_mpfb_data('rigs'), 'standard')
for r in ('game_engine', 'default'):
    W = json.load(open(f'{R}/weights.{r}.json')); W = W.get('weights', W); J = json.load(open(f'{R}/rig.{r}.json')); J = J.get('bones', J); names = sorted(J); w = np.zeros((len(a), len(names)), 'f4')
    for n, l in W.items():
        if n in J:
            for i, x in l: w[i, names.index(n)] = x
    out[r + '_w'] = w; out[r + '_names'] = np.array(names); json.dump(J, open(f'{S}/rig_{r}.json', 'w'))
np.savez(S + '/base.npz', **out); print('saved base', out['mh'].shape, out['f'].shape, 'height dm', np.ptp(out['mh'][groups['body']][:, 1]), [n for n in names if out['default_w'][:, names.index(n)].max() == 0][:10])
