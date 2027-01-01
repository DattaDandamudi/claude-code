"""Beauty pictures of the shipped GLBs in Cycles.    tools/bl.sh pipeline/vritra/render.py -- <unpacked folder> <out.png> <dawn|front|eye|coil> [width height samples]
The folder is $VRITRA_OUT/plain: what the packers write beside the shipped files, with PNG textures and no compression."""
import bpy, sys, math, os, json
from mathutils import Matrix, Vector, Quaternion, Euler
a = sys.argv[sys.argv.index('--') + 1:]; D, OUT, SHOT = a[:3]; W, H, SPP = [int(x) for x in (a[3:6] + ['1280', '800', '48'][len(a) - 3:])]
bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene; S.render.engine = 'CYCLES'; S.cycles.samples = SPP; S.cycles.use_denoising = True; S.cycles.device = 'CPU'; S.render.resolution_x, S.render.resolution_y = W, H; S.cycles.max_bounces = 5; S.cycles.volume_bounces = 0; S.view_settings.view_transform = 'AgX'; S.view_settings.look = 'AgX - Medium High Contrast'; S.render.threads_mode = 'FIXED'; S.render.threads = 2
C3 = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0))).to_4x4()                                # glTF (y up) to Blender
def load(n): before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=f'{D}/{n}.glb'); return [o for o in bpy.data.objects if o not in before]
def world(sun, el, az, strength, turb=3., haze=0., skyk=.25):
    w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; nt = w.node_tree; bg = nt.nodes['Background']; sk = nt.nodes.new('ShaderNodeTexSky'); types = [i.identifier for i in sk.bl_rna.properties['sky_type'].enum_items]; sk.sky_type = 'MULTIPLE_SCATTERING' if 'MULTIPLE_SCATTERING' in types else 'NISHITA'; sk.sun_disc = False; sk.sun_elevation = math.radians(max(el, 3)); sk.sun_rotation = math.radians(az); bg.inputs[1].default_value = skyk; nt.links.new(sk.outputs[0], bg.inputs[0])
    l = bpy.data.lights.new('sun', 'SUN'); l.energy = strength; l.color = sun; l.angle = math.radians(1.2); o = bpy.data.objects.new('sun', l); S.collection.objects.link(o); d = Vector((math.cos(math.radians(el)) * math.sin(math.radians(az)), math.cos(math.radians(el)) * math.cos(math.radians(az)), math.sin(math.radians(el)))); o.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    if haze:
        bpy.ops.mesh.primitive_cube_add(size=260, location=(0, 0, 60)); c = bpy.context.object; m = bpy.data.materials.new('haze'); m.use_nodes = True; n = m.node_tree; n.nodes.remove(n.nodes['Principled BSDF']); v = n.nodes.new('ShaderNodeVolumeScatter'); v.inputs['Density'].default_value = haze; v.inputs['Anisotropy'].default_value = .55; n.links.new(v.outputs[0], n.nodes['Material Output'].inputs['Volume']); c.data.materials.append(m); S.cycles.volume_step_rate = 4
def cam(p, t, lens=50, fstop=None, focus=None):
    c = bpy.data.cameras.new('c'); c.lens = lens; o = bpy.data.objects.new('c', c); S.collection.objects.link(o); p, t = C3 @ Vector(p), C3 @ Vector(t); o.location = p; o.rotation_euler = (p - t).to_track_quat('Z', 'Y').to_euler(); S.camera = o
    if fstop: c.dof.use_dof = True; c.dof.aperture_fstop = fstop; c.dof.focus_distance = focus or (p - t).length
def pose(objs, jaw=0., fang=0., lid=0., hood=0., tongue=(0, 0, 0, 0), gaze=(0, 0), brow=0., lod=0):
    arm = next(o for o in objs if o.type == 'ARMATURE')
    def turn(b, e): p = arm.pose.bones[b]; p.rotation_mode = 'QUATERNION'; p.rotation_quaternion = e.to_quaternion() @ p.rotation_quaternion if False else e.to_quaternion()
    R = math.radians; x = lambda d: Euler((R(d), 0, 0))
    rest = {b.name: b.bone for b in arm.pose.bones}
    # the importer keeps the glTF node pose as the pose, so turns go on top of it
    def add(b, ax, d): p = arm.pose.bones.get(b); p.rotation_mode = 'QUATERNION'; p.rotation_quaternion = p.rotation_quaternion @ Quaternion(ax, R(d))
    add('jaw', (1, 0, 0), jaw); [add('fang_' + s, (1, 0, 0), -78 * fang) for s in 'lr']; [add('lid_' + s, (1, 0, 0), lid) for s in 'lr']; add('hood_l', (0, 1, 0), -hood); add('hood_r', (0, 1, 0), hood)
    for i, d in enumerate(tongue): add(f'tongue_{i + 1:02d}', (1, 0, 0), d)
    for s in 'lr':
        o = next((o for o in objs if o.name.startswith('eye_' + s)), None)
        if o: o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = o.rotation_quaternion @ Euler((R(gaze[1]), R(gaze[0]), 0)).to_quaternion()
    for o in objs:
        if '_LOD' in o.name and o.type == 'MESH' and not o.name.split('.')[0].endswith(f'_LOD{lod}'): o.hide_render = True
        if o.type == 'MESH' and o.data.shape_keys and brow: k = o.data.shape_keys.key_blocks.get('brow_sad'); k and setattr(k, 'value', brow)
def material_fix():
    for m in bpy.data.materials:
        if m.name.startswith('vritra_throat_film'): t = m.node_tree; v = t.nodes.new('ShaderNodeVertexColor'); v.layer_name = 'Color'; t.links.new(v.outputs['Alpha'], t.nodes.get('Principled BSDF').inputs['Alpha'])
        if m.name.startswith('vritra_cornea'): n = m.node_tree.nodes.get('Principled BSDF'); n.inputs['Alpha'].default_value = .16
def rock(loc, r, h, seed):
    import random; g = random.Random(seed); bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=r, depth=h, location=loc); o = bpy.context.object; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.subdivide(number_cuts=6); bpy.ops.object.mode_set(mode='OBJECT'); s = o.modifiers.new('s', 'SUBSURF'); s.subdivision_type = 'SIMPLE'; s.levels = s.render_levels = 2
    for sc, st in ((3., .9), (.9, .35)): t = bpy.data.textures.new('t', 'VORONOI'); t.noise_scale = sc; d = o.modifiers.new('d', 'DISPLACE'); d.texture = t; d.strength = st; d.texture_coords = 'GLOBAL'
    m = bpy.data.materials.new('rock'); m.use_nodes = True; n = m.node_tree; p = n.nodes['Principled BSDF']; p.inputs['Roughness'].default_value = .9; t = n.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(f'{os.environ["VAJRA_TEX_CACHE"]}/quarry_wall/col.jpg'); t.projection = 'BOX'; t.projection_blend = .3; tc = n.nodes.new('ShaderNodeTexCoord'); mp = n.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (.16,) * 3; n.links.new(tc.outputs['Object'], mp.inputs[0]); n.links.new(mp.outputs[0], t.inputs[0]); mx = n.nodes.new('ShaderNodeVectorMath'); mx.operation = 'MULTIPLY'; mx.inputs[1].default_value = (.42, .40, .40); n.links.new(t.outputs[0], mx.inputs[0]); n.links.new(mx.outputs[0], p.inputs['Base Color']); o.data.materials.clear(); o.data.materials.append(m); return o
def ground(z=0., wet=False):
    bpy.ops.mesh.primitive_plane_add(size=400, location=(0, 0, z)); o = bpy.context.object; m = bpy.data.materials.new('g'); m.use_nodes = True; p = m.node_tree.nodes['Principled BSDF']; p.inputs['Base Color'].default_value = (.06, .055, .05, 1); p.inputs['Roughness'].default_value = .35 if wet else .9; o.data.materials.append(m)
def bend(objs, curve, z0, lod=0):
    """Lay pieces along a curve: curve(s) -> (point, tangent toward the head, up) in glTF space; z0: metres of the piece's origin along the curve."""
    import numpy as np
    for o in objs:
        if o.type != 'MESH': continue
        if not o.name.split('.')[0].endswith(f'_LOD{lod}'): o.hide_render = True; continue
        me = o.data; n = len(me.vertices); X = np.empty(n * 3); me.vertices.foreach_get('co', X); X = X.reshape(-1, 3); G = np.stack([X[:, 0], X[:, 2], -X[:, 1]], 1); P, T, U = curve(z0 + G[:, 2]); S_ = np.cross(U, T); Q = P + S_ * G[:, :1] + U * G[:, 1:2]; nr = np.empty(n * 3) ; cn = np.empty(len(me.corner_normals) * 3); me.corner_normals.foreach_get('vector', cn); cn = cn.reshape(-1, 3); vi = np.empty(len(me.loops), int); me.loops.foreach_get('vertex_index', vi); gn = np.stack([cn[:, 0], cn[:, 2], -cn[:, 1]], 1); q = S_[vi] * gn[:, :1] + U[vi] * gn[:, 1:2] + T[vi] * gn[:, 2:]; B = np.stack([Q[:, 0], -Q[:, 2], Q[:, 1]], 1); me.vertices.foreach_set('co', B.ravel()); me.normals_split_custom_set(np.stack([q[:, 0], -q[:, 2], q[:, 1]], 1).tolist()); me.update(); o.parent = None; o.matrix_world = Matrix.Identity(4)
if SHOT in ('dawn', 'front', 'eye'):
    h = load('vritra_head'); b = load('vritra_body'); keep = [o for o in b if o.name.startswith('neck')]; [bpy.data.objects.remove(o) for o in list(b) if o not in keep and o.type == 'MESH']; [setattr(o, 'hide_render', not o.name.split('.')[0].endswith('_LOD0')) for o in keep if o.type == 'MESH']; material_fix()
    if SHOT == 'dawn': pose(h, jaw=7, brow=1., gaze=(-6, 4), lid=4); world((1, .66, .38), 9, 62, 7., haze=.004, skyk=.14); cam((14.5, .4, 19.5), (.1, 1.0, 2.2), 52); S.view_settings.exposure = .1
    if SHOT == 'front': pose(h, jaw=52, fang=1., hood=18, lid=-16, brow=.3, tongue=(-6, -9, -8, 10)); world((1, .80, .62), 24, 150, 3.4, haze=.004); cam((4.2, -1.5, 19.5), (0, -.5, 4), 62); S.view_settings.exposure = .25
    if SHOT == 'eye': pose(h, jaw=3, brow=1., gaze=(4, 3)); world((1, .78, .55), 22, 105, 4.); cam((6.1, 1.35, 6.0), (1.7, .78, 4.1), 85, fstop=2.0); S.view_settings.exposure = .1
else:
    import numpy as np; b = load('vritra_body'); R_, pitch = 8.6, 7.4; L1 = math.hypot(2 * math.pi * R_, pitch)
    def curve(s): t = s / L1 * 2 * math.pi; c, si = np.cos(t), np.sin(t); P = np.stack([R_ * c, 4. + pitch * t / (2 * math.pi), R_ * si], 1); T = np.stack([-2 * math.pi * R_ * si, np.full_like(t, pitch), 2 * math.pi * R_ * c], 1) / L1; out = np.stack([c, t * 0, si], 1); U = out * .82 + np.array((0, .57, 0)); U -= T * (U * T).sum(1, keepdims=True); U /= np.linalg.norm(U, axis=1, keepdims=True); return P, T, U
    src = {n: [o for o in b if o.name.startswith(n + '_LOD0')][0] for n in ('ring_a', 'ring_b', 'ring_wound_l')}; order = ['ring_a', 'ring_b', 'ring_a', 'ring_b', 'ring_wound_l'] * 4; made = []
    for i, n in enumerate(order): o = src[n].copy(); o.data = src[n].data.copy(); o.name = f'r{i}_LOD0'; S.collection.objects.link(o); bend([o], curve, i * 4. - 8); made.append(o)
    [bpy.data.objects.remove(o) for o in b if o not in made]; rock((0, 0, 14), 5.3, 44, 3); ground(0, True); world((1, .74, .50), 17, 120, 4., haze=.003); cam((25, 7.5, 29), (0, 8.8, 0), 40); S.view_settings.exposure = .1
S.render.filepath = OUT; bpy.ops.render.render(write_still=True); print('wrote', OUT)
