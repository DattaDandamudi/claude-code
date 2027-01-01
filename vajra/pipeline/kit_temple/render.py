"""Cycles look-dev for the kit. tools/bl.sh pipeline/kit_temple/render.py -- scene out.png [samples] [w h]. Scenes: sheetA sheetB sheetC hall shikhara gopuram forge chamber."""
import bpy, sys, os, json, math, numpy as np
from mathutils import Matrix, Vector
a = sys.argv[sys.argv.index('--') + 1:]; SC, OUTP = a[0], a[1]; SPP = int(a[2]) if len(a) > 2 else 48; W, H = (int(a[3]), int(a[4])) if len(a) > 4 else (1600, 900); LOD = int(os.environ.get('LOD', 0))
S0 = os.environ.get('KIT_TEX', '') # folder with the PNG sources of the textures (textures/src/out, trimsheet/out); flat colours without it
CACHE = os.environ.get('KIT_CACHE', os.path.join(os.path.dirname(os.path.abspath(__file__)), '.cache')); ROOT = os.path.abspath(os.path.dirname(os.path.abspath(__file__)) + '/../..'); LIB = json.load(open(ROOT + '/assets/textures/materials.json'))['materials']
TX = [S0 + '/textures/src/out/%s_%s.png', S0 + '/trimsheet/out/%s_%s.png']
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; sc.render.engine = 'CYCLES'; cy = sc.cycles; cy.device = 'CPU'; cy.samples = SPP; cy.use_denoising = True; cy.max_bounces = 6; cy.diffuse_bounces = 4; cy.glossy_bounces = 3; cy.use_adaptive_sampling = True; cy.adaptive_threshold = .03; sc.render.resolution_x, sc.render.resolution_y = W, H; sc.render.filepath = OUTP; sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'; sc.render.threads_mode = 'FIXED'; sc.render.threads = 3
def img(n, k):
    if n.startswith('trim') and k != 'col': n = 'trim'
    for t in TX:
        p = t % (n, k)
        if os.path.exists(p): i = bpy.data.images.load(p, check_existing=True); i.colorspace_settings.name = 'sRGB' if k == 'col' else 'Non-Color'; return i
MM = {}
def material(name):
    if name in MM: return MM[name]
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; N, L = nt.nodes, nt.links; b = N['Principled BSDF']; n = name[2:]; MM[name] = m; q = LIB.get(n); special = {'M_ghee_oil': ((.62, .36, .05), .08, 0), 'M_soot_wick': ((.045, .035, .03), .95, 0), 'M_slag_molten': ((.1, .05, .03), .7, 0)}.get(name)
    if special: b.inputs['Base Color'].default_value = (*special[0], 1); b.inputs['Roughness'].default_value = special[1]; (name == 'M_slag_molten') and (b.inputs['Emission Color'].__setattr__('default_value', (1, .26, .03, 1)), b.inputs['Emission Strength'].__setattr__('default_value', 8)); return m
    trim = n.startswith('trim'); uv = N.new('ShaderNodeUVMap'); mp = N.new('ShaderNodeMapping'); s = 1. if trim else 1 / (q or {}).get('tile', 2.); mp.inputs['Scale'].default_value = (s, s, s); L.new(uv.outputs[0], mp.inputs[0]); src = mp.outputs[0]; col = img(n, 'col'); at = N.new('ShaderNodeVertexColor'); at.layer_name = 'Color'; sep = N.new('ShaderNodeSeparateColor'); L.new(at.outputs[0], sep.inputs[0])
    if col: t = N.new('ShaderNodeTexImage'); t.image = col; L.new(src, t.inputs[0]); c = t.outputs[0]
    else: c = N.new('ShaderNodeRGB').outputs[0]; c.default_value = (*(q or {}).get('avg', {}).get('col', (.4, .35, .3)), 1)
    met = n in ('bronze_aged', 'brass', 'gold', 'copper', 'iron', 'trim_bronze'); w = N.new('ShaderNodeMixRGB'); w.blend_type = 'MIX'; w.inputs[2].default_value = (.62, .55, .45, 1) if not met else (.9, .7, .4, 1); mul = N.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'; mul.inputs[1].default_value = .28 if not met else .15; L.new(sep.outputs[1], mul.inputs[0]); L.new(mul.outputs[0], w.inputs[0]); L.new(c, w.inputs[1]); d = N.new('ShaderNodeMixRGB'); d.blend_type = 'MULTIPLY'; d.inputs[2].default_value = (.42, .37, .32, 1); L.new(sep.outputs[2], d.inputs[0]); L.new(w.outputs[0], d.inputs[1]); L.new(d.outputs[0], b.inputs['Base Color'])
    nr = img(n, 'nrm')
    if nr: t = N.new('ShaderNodeTexImage'); t.image = nr; L.new(src, t.inputs[0]); nm = N.new('ShaderNodeNormalMap'); L.new(t.outputs[0], nm.inputs[1]); L.new(nm.outputs[0], b.inputs['Normal'])
    ar = img(n, 'arm')
    if ar: t = N.new('ShaderNodeTexImage'); t.image = ar; L.new(src, t.inputs[0]); s2 = N.new('ShaderNodeSeparateColor'); L.new(t.outputs[0], s2.inputs[0]); L.new(s2.outputs[1], b.inputs['Roughness'])
    else: b.inputs['Roughness'].default_value = .35 if met else .75
    b.inputs['Metallic'].default_value = 1. if met else 0.; return m
ME = {}
def mesh(n, l=None):
    l = LOD if l is None else l
    if (n, l) in ME: return ME[n, l]
    D = np.load(f'{CACHE}/{n}.npz'); V, T, U, C, NN, MI = [], [], [], [], [], []; nv = 0; names = [str(x) for x in D[f'L{l}_m']]
    for i, m in enumerate(names): p = {k: D[f'L{l}_{i}_{k}'] for k in ('pos', 'nrm', 'uv', 'col', 'idx')}; V.append(p['pos']); T.append(p['idx'].astype(np.int64) + nv); nv += len(p['pos']); U.append(p['uv']); C.append(p['col']); NN.append(p['nrm']); MI.append(np.full(len(p['idx']), i))
    V, T, U, C, NN, MI = (np.concatenate(x) for x in (V, T, U, C, NN, MI)); ok = (T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2]); T, MI = T[ok], MI[ok]; z = lambda v: np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1); me = bpy.data.meshes.new(f'{n}_{l}'); me.vertices.add(len(V)); me.vertices.foreach_set('co', z(V).astype(np.float32).ravel()); me.loops.add(T.size); me.loops.foreach_set('vertex_index', T.ravel().astype(np.int32)); me.polygons.add(len(T)); me.polygons.foreach_set('loop_start', np.arange(0, T.size, 3, dtype=np.int32)); me.polygons.foreach_set('material_index', MI.astype(np.int32)); [me.materials.append(material(m)) for m in names]; me.polygons.foreach_set('use_smooth', np.ones(len(T), bool)); me.update(calc_edges=True); ul = me.uv_layers.new(name='UVMap'); ul.data.foreach_set('uv', U[T.ravel()].astype(np.float32).ravel()); ca = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT'); ca.data.foreach_set('color', C.astype(np.float32).ravel()); me.normals_split_custom_set_from_vertices(z(NN)); ME[n, l] = me; return me
def put(n, x=0, y=0, z=0, ry=0., s=1., l=None): # game coordinates: y up, front +Z
    o = bpy.data.objects.new(n, mesh(n, l)); o.matrix_world = Matrix.Translation((x, -z, y)) @ Matrix.Rotation(ry, 4, 'Z') @ Matrix.Scale(s, 4); sc.collection.objects.link(o); return o
def ground(y=0., col=(.32, .25, .17), size=400): me = bpy.data.meshes.new('g'); me.from_pydata([(-size, -size, y), (size, -size, y), (size, size, y), (-size, size, y)], [], [(0, 1, 2, 3)]); m = bpy.data.materials.new('ground'); m.use_nodes = True; m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*col, 1); m.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = .95; me.materials.append(m); o = bpy.data.objects.new('g', me); sc.collection.objects.link(o)
def sky(el=28, az=-50, st=1., sun=1.): w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; nt = w.node_tree; k = nt.nodes.new('ShaderNodeTexSky'); k.sky_type = 'NISHITA'; k.sun_elevation = math.radians(el); k.sun_rotation = math.radians(az); k.sun_intensity = .35 * sun; k.sun_size = math.radians(1.2); k.dust_density = 2.2; k.air_density = 1.2; nt.links.new(k.outputs[0], nt.nodes['Background'].inputs[0]); nt.nodes['Background'].inputs[1].default_value = .12 * st
def cam(p, t, fov=40.): c = bpy.data.cameras.new('c'); c.lens_unit = 'FOV'; c.angle = math.radians(fov); o = bpy.data.objects.new('c', c); sc.collection.objects.link(o); P, Q = Vector((p[0], -p[2], p[1])), Vector((t[0], -t[2], t[1])); o.location = P; o.rotation_euler = (Q - P).to_track_quat('-Z', 'Y').to_euler(); sc.camera = o; c.clip_end = 2000
def lamp(p, e, col=(1, .55, .2), r=.15): d = bpy.data.lights.new('l', 'POINT'); d.energy = e; d.color = col; d.shadow_soft_size = r; o = bpy.data.objects.new('l', d); o.location = (p[0], -p[2], p[1]); sc.collection.objects.link(o)
def row(items, z, gap=.7):
    ws = []; 
    for n in items: v = np.array([c for v_ in mesh(n).vertices for c in v_.co[:1]]) if False else None; b = np.array(bpy.data.objects.new('t', mesh(n)).bound_box); ws.append((n, b[:, 0].min(), b[:, 0].max()))
    tot = sum(h - l for _, l, h in ws) + gap * (len(ws) - 1); x = -tot / 2
    for n, l, h in ws: put(n, x - l, 0, z); x += h - l + gap
    return tot
exp = 0.
if SC == 'sheetA': ground(); sky(38, -60); row('pillar_square pillar_turned pillar_yali torana door_3 wall_3 wall_niche_3 wall_jali_3'.split(), 0); row('plinth_3 plinth_corner cornice_3 parapet_3 kakshasana_3 stair_3'.split(), 5.5); row('bracket beam_3 beam_6 floor_3a floor_3b floor_3c'.split(), 10); cam((1.5, 6.5, 27), (0, 1.6, 3.5), 52)
elif SC == 'sheetB': ground(); sky(38, -60); row('door_grand forge_hearth deepa_stambha dhvaja_stambha shikhara_small'.split(), -4, 1.6); row('stair_grand_9 bellows anvil bell_large bell_small lamp_hanging'.split(), 5, 1.); row('broken_pillar_a broken_pillar_b rubble_a rubble_b rubble_c'.split(), 9.5, 1.); cam((2, 7, 27), (0, 3.4, 0), 50)
elif SC == 'props': ground(); sky(38, -60); row('anvil bell_large bell_small lamp_hanging'.split(), 0, .35); [put('diya', x, 0, .75, r) for x, r in ((-.45, .3), (-.3, 1.7), (-.62, 2.9))]; put('bell_large_clapper', .1, .80, 0) if False else None; cam((.5, 1.1, 3.6), (0, .55, 0), 42)
elif SC == 'hall':
    ground(0, (.25, .2, .14)); sky(24, -128, 1.0, 1.2); fy = 1.5
    for i in range(-3, 3): put('plinth_3', i * 3 + 1.5, 0, 9.0); put('plinth_3', -9.0, 0, i * 3 + 1.5, -math.pi / 2); put('plinth_3', 9., 0, i * 3 + 1.5, math.pi / 2)
    [put('plinth_corner', s * 9., 0, 9., r) for s, r in ((1, 0), (-1, -math.pi / 2))]
    for i in range(-3, 3):
        for j in range(-3, 3): put('floor_3' + 'abc'[(i * 5 + j * 3) % 3], i * 3 + 1.5, fy - .3, j * 3 + 1.5, ((i + j) % 4) * math.pi / 2)
    PX = (-9 + .6, -3, 3, 9 - .6)
    for i, x in enumerate(PX):
        for j, z in enumerate(PX): put('pillar_yali' if j == 3 and i in (1, 2) else 'pillar_turned' if i in (1, 2) else 'pillar_square', x, fy, z); put('bracket', x, fy + 4.5, z)
    yb = fy + 5.1
    for z in PX: [put('beam_6', x, yb, z) for x in (-6, 0, 6)]
    for x in PX: [put('beam_6', x, yb, z, math.pi / 2) for z in (-6, 0, 6)]
    for x in (-6, 0, 6):
        for z in (-6, 0, 6): put('ceiling_lotus', x, yb + .6, z); put('roof_slab_6', x, yb + 1.4, z)
    for i in range(-3, 3): put('cornice_3', i * 3 + 1.5, yb + .6, 9.3); put('parapet_3', i * 3 + 1.5, yb + 1.4, 8.9); put('wall_niche_3' if i % 2 else 'wall_3', i * 3 + 1.5, fy, -9 + .0); put('wall_jali_3' if i % 2 else 'wall_3', -9., fy, i * 3 + 1.5, math.pi / 2); 
    [put('kakshasana_3', 9. - .45, fy, i * 3 + 1.5, math.pi / 2) for i in range(-3, 3)]; put('stair_3', 0, 0, 10.95); put('lamp_hanging', 0, fy + 3.2, 0); [lamp((.2 * math.sin(k * 1.257), fy + 3.62, .2 * math.cos(k * 1.257)), 9) for k in range(5)]
    if a[-1] == 'in': exp = .9; cam((-1.4, fy + 1.65, 8.2), (.9, fy + 3.0, -3), 66)
    else: cam((13, 3.2, 21), (0, 4.6, 6), 50)
elif SC == 'shikhara': ground(); sky(20, -62, 1.); put('shikhara_main'); put('door_grand', 0, 0, 7.65); cam((27, 2.2, 42), (0, 20.5, 0), 54); [put('shikhara_small', s * 14.5, 0, 9) for s in (-1, 1)]
elif SC == 'shikhara2': ground(); sky(32, -40, 1.); put('shikhara_main'); cam((13, 9, 25), (2, 13, 0), 50)
elif SC == 'gopuram': ground(); sky(20, -62, 1.); put('gopuram'); put('deepa_stambha', 7.5, 0, 14); put('dhvaja_stambha', -8, 0, 13); cam((13, 1.8, 34), (0, 15.2, 0), 52)
elif SC == 'chamber': ground(0, (.12, .1, .09)); sky(18, -170, 1., 1.6); put('shikhara_main'); put('forge_hearth', 0, 0, -1.5); put('anvil', 2.6, 0, 2.4, .4); put('bellows', -4.6, 0, -1.8, math.pi / 2); lamp((0, 1.9, -2), 900, (1, .42, .12), .5); exp = 1.; cam((1.6, 1.7, 6.3), (-.3, 4.6, -3), 74)
elif SC == 'one': ground(); sky(38, -50); put(a[-1]); b = np.array(sc.collection.objects[a[-1]].bound_box); r = np.linalg.norm(b.max(0) - b.min(0)) / 2; c = (b.max(0) + b.min(0)) / 2; d = r / math.sin(math.radians(17)); cam((c[0] + d * .5, c[2] + d * .25, -c[1] + d * .8), (c[0], c[2], -c[1]), 34)
sc.view_settings.exposure = exp; bpy.ops.render.render(write_still=True)
