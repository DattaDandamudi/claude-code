"""MakeHuman (CC0) bodies through MPFB, posed for the statues.  tools/bl.sh pipeline/statues/bodies.py -- <outdir> [name ...]
Writes <outdir>/<name>.npz: V (metres, Y up, Z front), F, and J_<bone> head/tail positions for hanging jewellery on."""
import bpy, sys, os, math, json
import numpy as np
from mathutils import Matrix, Vector, Quaternion, Euler
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0]; ONLY = argv[1:]
from bl_ext.user_default.mpfb.services.humanservice import HumanService
from bl_ext.user_default.mpfb.services.targetservice import TargetService
from bl_ext.user_default.mpfb.services.locationservice import LocationService
TD = LocationService.get_mpfb_data('targets')

BASE = dict(gender=1., age=.5, muscle=.6, weight=.45, proportions=.8, height=.55, cupsize=.5, firmness=.5, race=dict(asian=.25, caucasian=.5, african=.25))
"""Pose: bone -> list of (axis, degrees) in the armature's world axes (x right of the viewer, y up, z front), applied after its parent."""
def reset():
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)

def make(name, macro, targets, pose, clay=None, sub=2):
    reset(); info = TargetService.get_default_macro_info_dict()
    for k, v in {**BASE, **macro}.items(): info[k] = v
    ob = HumanService.create_human(mask_helpers=False, detailed_helpers=True, extra_vertex_groups=True, feet_on_ground=True, scale=.1, macro_detail_dict=info)
    for t, w in targets.items():
        p = os.path.join(TD, t + '.target.gz')
        if not os.path.exists(p): print('NO TARGET', t); continue
        TargetService.load_target(ob, p, weight=w, name=os.path.basename(t))
    rig = HumanService.add_builtin_rig(ob, 'default'); bpy.context.view_layer.update()
    TargetService.bake_targets(ob)
    return ob, rig

def pose_rig(rig, pose):
    """pose steps, in order. World axes are the game's (x viewer's right, y up, z to the viewer).
    (bone, 'rot', axis, deg) turn at the bone head | (bone, 'aim', (x, y, z)) shortest turn that points the bone there | (bone, 'twist', deg) about its own length
    ('fist.L', deg1, deg2, deg3, thumb) curl the fingers | (bone, 'to', (x, y, z)) move the whole chain"""
    bpy.context.view_layer.objects.active = rig; bpy.ops.object.mode_set(mode='POSE'); G2B = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))
    def turn(pb, q): M = pb.matrix.copy(); h = M.translation.copy(); pb.matrix = Matrix.Translation(h) @ q.to_matrix().to_4x4() @ Matrix.Translation(-h) @ M; bpy.context.view_layer.update()
    for st in pose:
        if st[0].startswith('fist'):
            S = st[0][-2:]; B = rig.pose.bones; dg = st[1:4]; ax = lambda: (B['finger2-1' + S].head - B['finger5-1' + S].head).normalized() * (1 if S == '.L' else -1)
            for f in '2345':
                for sg in '123': turn(B[f'finger{f}-{sg}{S}'], Quaternion(ax(), math.radians(-dg[int(sg) - 1])))
            if len(st) > 4:
                w = (B['finger3-1' + S].head - B['wrist' + S].head).normalized()
                for sg, k in zip('123', (.5, 1, .8)): turn(B['finger1-' + sg + S], Quaternion((ax() * .7 + w * (.6 if S == '.L' else -.6)).normalized(), math.radians(-st[4] * k)))
            continue
        pb = rig.pose.bones.get(st[0])
        if pb is None: print('NO BONE', st[0]); continue
        if st[1] == 'rot': turn(pb, Quaternion(G2B @ Vector({'x': (1, 0, 0), 'y': (0, 1, 0), 'z': (0, 0, 1)}[st[2]]), math.radians(st[3])))
        elif st[1] == 'aim': turn(pb, (pb.tail - pb.head).rotation_difference(G2B @ Vector(st[2])))
        elif st[1] == 'twist': turn(pb, Quaternion((pb.tail - pb.head).normalized(), math.radians(st[2])))
    bpy.ops.object.mode_set(mode='OBJECT')

def export(name, ob, rig, sub=2):
    me = ob.data; g = ob.vertex_groups.get('body'); keep = np.zeros(len(me.vertices), bool)
    for v in me.vertices:
        for x in v.groups:
            if x.group == g.index and x.weight > .5: keep[v.index] = True
    for m in list(ob.modifiers):
        if m.type != 'ARMATURE': ob.modifiers.remove(m)
    s = ob.modifiers.new('sub', 'SUBSURF'); s.levels = sub; s.render_levels = sub; s.subdivision_type = 'CATMULL_CLARK'
    # drop helper geometry first
    import bmesh
    bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table(); bmesh.ops.delete(bm, geom=[v for v in bm.verts if not keep[v.index]], context='VERTS')
    hol = [e for e in bm.edges if e.is_boundary]; r = bmesh.ops.holes_fill(bm, edges=hol, sides=0); print(name, 'boundary edges', len(hol), 'filled', len(r['faces'])); bm.to_mesh(me); bm.free()
    dg = bpy.context.evaluated_depsgraph_get(); ev = ob.evaluated_get(dg); m2 = ev.to_mesh(); m2.calc_loop_triangles(); n = len(m2.vertices); V = np.empty(n * 3); m2.vertices.foreach_get('co', V); V = V.reshape(-1, 3); T = np.empty(len(m2.loop_triangles) * 3, np.int32); m2.loop_triangles.foreach_get('vertices', T); T = T.reshape(-1, 3)
    V = np.stack([V[:, 0], V[:, 2], -V[:, 1]], 1); J = {}
    for b in rig.pose.bones: h, t = rig.matrix_world @ b.head, rig.matrix_world @ b.tail; J['J_' + b.name] = np.array([[h.x, h.z, -h.y], [t.x, t.z, -t.y]])
    np.savez_compressed(os.path.join(OUT, name + '.npz'), V=V.astype(np.float32), F=T, **J); print('WROTE', name, len(V), len(T), V.min(0).round(2), V.max(0).round(2))

if __name__ == '__main__':
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import poses
    for n, spec in poses.SPECS.items():
        if ONLY and n not in ONLY: continue
        ob, rig = make(n, spec['macro'], spec['targets'], None)
        if 'bones' in argv: print([b.name for b in rig.pose.bones])
        pose_rig(rig, spec['pose']); export(n, ob, rig)
