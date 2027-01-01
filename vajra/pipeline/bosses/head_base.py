"""tools/bl.sh pipeline/bosses/head_base.py -- out.npz : the calm human head (MakeHuman, CC0) that the Dvarapala's bronze face is carved from. Y up, Z front, metres, life size."""
import bpy, sys, os, numpy as np, bmesh
from bl_ext.user_default.mpfb.services.humanservice import HumanService
from bl_ext.user_default.mpfb.services.targetservice import TargetService
from bl_ext.user_default.mpfb.services.locationservice import LocationService
OUT = sys.argv[sys.argv.index('--') + 1]; TD = LocationService.get_mpfb_data('targets')
info = TargetService.get_default_macro_info_dict(); info.update(gender=.72, age=.42, muscle=.5, weight=.58, proportions=.95, height=.55, cupsize=.3, firmness=.5, race=dict(asian=.45, caucasian=.3, african=.25))
E = 'expression/units/caucasian/'; both = lambda d: {f'{a}/{s}-{b}': w for (a, b), w in d.items() for s in 'lr'}
T = {'head/head-round': .55, 'head/head-oval': .25, 'head/head-fat-incr': .25, E + 'mouth-corner-puller': .42, 'mouth/mouth-angles-up': .55, 'mouth/mouth-upperlip-volume-incr': .55, 'mouth/mouth-lowerlip-volume-incr': .7, 'mouth/mouth-cupidsbow-incr': .5, 'mouth/mouth-scale-horiz-decr': .15, 'mouth/mouth-upperlip-height-incr': .3,
     'nose/nose-greek-incr': .55, 'nose/nose-scale-horiz-decr': .25, 'nose/nose-hump-decr': .5, 'nose/nose-point-width-decr': .2, 'chin/chin-height-decr': .25, 'chin/chin-cleft-decr': .5, 'chin/chin-prominent-incr': .2, 'forehead/forehead-nubian-incr': .15, 'neck/neck-scale-horiz-incr': .2,
     **both({('eyes', 'eye-scale-incr'): .9, ('eyes', 'eye-corner2-up'): .35, ('cheek', 'cheek-volume-incr'): .35, ('cheek', 'cheek-inner-incr'): .3, ('cheek', 'cheek-bones-decr'): .4, ('ears', 'ear-lobe-incr'): 1., ('ears', 'ear-scale-vert-incr'): .6, ('eyes', 'eye-bag-decr'): .8})}
for s in ('left', 'right'): T[E + f'eye-{s}-closure'] = .66
ob = HumanService.create_human(mask_helpers=False, detailed_helpers=True, extra_vertex_groups=True, feet_on_ground=True, scale=.1, macro_detail_dict=info)
for t, w in T.items():
    p = os.path.join(TD, t + '.target.gz')
    if os.path.exists(p): TargetService.load_target(ob, p, weight=w, name=os.path.basename(t))
    else: print('NO TARGET', t)
rig = HumanService.add_builtin_rig(ob, 'default'); bpy.context.view_layer.update(); TargetService.bake_targets(ob)
J = {}
for b in rig.pose.bones: h, t = rig.matrix_world @ b.head, rig.matrix_world @ b.tail; J['J_' + b.name] = np.array([[h.x, h.z, -h.y], [t.x, t.z, -t.y]])
me = ob.data; g = ob.vertex_groups.get('body').index; cut = J['J_neck02'][0][1] - .03
for m in list(ob.modifiers):
    if m.type != 'ARMATURE': ob.modifiers.remove(m)
bm = bmesh.new(); bm.from_mesh(me); dl = bm.verts.layers.deform.active; bmesh.ops.delete(bm, geom=[v for v in bm.verts if v[dl].get(g, 0) < .5 or v.co.z < cut], context='VERTS'); bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0); bm.to_mesh(me); bm.free()
s = ob.modifiers.new('sub', 'SUBSURF'); s.levels = s.render_levels = 2
ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()); m2 = ev.to_mesh(); m2.calc_loop_triangles(); n = len(m2.vertices); V = np.empty(n * 3); m2.vertices.foreach_get('co', V); V = V.reshape(-1, 3); F = np.empty(len(m2.loop_triangles) * 3, np.int32); m2.loop_triangles.foreach_get('vertices', F)
V = np.stack([V[:, 0], V[:, 2], -V[:, 1]], 1); np.savez_compressed(OUT, V=V.astype('f4'), F=F.reshape(-1, 3), **J); print('HEAD', n, V.min(0).round(3), V.max(0).round(3), [k for k in J if 'eye' in k or 'head' in k or 'neck' in k], J['J_eye.L'])
