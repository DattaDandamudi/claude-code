"""Dusk preview in Cycles from the shipped GLB, with stand-in procedural materials for the shared library names.
bl.sh render.py -- file.glb out.png "piece:LOD:x,z,rotdeg;piece2:..." camx,camy,camz,tx,ty,tz [fov] [WxH] [spp] [sunaz_deg] [sun_el]"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, numpy as np, math
from mathutils import Vector, Matrix
A = sys.argv[sys.argv.index('--') + 1:]
glbs, out, items, cam = A[0].split(','), A[1], A[2].replace('@', ':'), [float(v) for v in A[3].split(',')]
fov = float(A[4]) if len(A) > 4 else 40
W, H = (int(v) for v in (A[5] if len(A) > 5 else '960x540').split('x'))
spp = int(A[6]) if len(A) > 6 else 48
saz = float(A[7]) if len(A) > 7 else 215
sel = float(A[8]) if len(A) > 8 else 7
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
for f in glbs:
    bpy.ops.import_scene.gltf(filepath=f)
nodes = {o.name: o for o in bpy.data.objects}


def b(p):
    return Vector((p[0], -p[2], p[1]))


COL = {  # a, b, scale, bump, rough, metal
    'M_bark_banyan': ((0.23, 0.19, 0.155), (0.09, 0.07, 0.055), 7, 0.6, 0.92, 0), 'M_rock_scree': ((0.36, 0.31, 0.25), (0.17, 0.15, 0.13), 5, 0.5, 0.9, 0),
    'M_plaster_lime': ((0.55, 0.47, 0.37), (0.40, 0.32, 0.24), 3, 0.18, 0.92, 0), 'M_thatch': ((0.42, 0.33, 0.19), (0.17, 0.125, 0.075), 22, 0.3, 0.95, 0), 'M_wood_old': ((0.21, 0.15, 0.10), (0.085, 0.058, 0.04), 10, 0.4, 0.8, 0),
    'M_terracotta': ((0.44, 0.19, 0.10), (0.27, 0.115, 0.065), 6, 0.12, 0.85, 0), 'M_cloth_cotton': ((0.62, 0.33, 0.09), (0.48, 0.24, 0.06), 9, 0.1, 0.95, 0), 'M_leather': ((0.16, 0.09, 0.05), (0.08, 0.045, 0.03), 14, 0.2, 0.6, 0),
    'M_bone': ((0.63, 0.55, 0.42), (0.42, 0.33, 0.22), 8, 0.15, 0.6, 0), 'M_cracked_mud': ((0.33, 0.25, 0.18), (0.18, 0.135, 0.095), 4, 0.5, 0.95, 0), 'M_dust_ground': ((0.42, 0.33, 0.23), (0.33, 0.25, 0.17), 3, 0.2, 0.96, 0),
    'M_sandstone_buff': ((0.50, 0.40, 0.28), (0.36, 0.27, 0.18), 4, 0.35, 0.9, 0), 'M_bronze_aged': ((0.40, 0.27, 0.12), (0.12, 0.13, 0.09), 9, 0.1, 0.42, 1), 'M_brass': ((0.62, 0.43, 0.16), (0.35, 0.23, 0.09), 9, 0.06, 0.35, 1), 'M_copper': ((0.58, 0.28, 0.16), (0.25, 0.13, 0.08), 9, 0.06, 0.4, 1), 'M_iron': ((0.12, 0.1, 0.09), (0.16, 0.07, 0.04), 14, 0.2, 0.7, 0.6),
    'M_gneiss_cliff': ((0.33, 0.30, 0.27), (0.18, 0.165, 0.15), 4, 0.5, 0.9, 0)}


import json
LIB = os.environ.get('KITLIB', ''); TEXD = json.load(open(LIB + '/lib.json')) if LIB else {}


def libmat(m, nm):
    d = TEXD[nm]; m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); N = nt.nodes.new; L = nt.links.new
    o = N('ShaderNodeOutputMaterial'); p = N('ShaderNodeBsdfPrincipled'); L(p.outputs[0], o.inputs[0]); p.inputs['Roughness'].default_value = d['rough']
    uv = N('ShaderNodeUVMap'); mp = N('ShaderNodeMapping'); L(uv.outputs[0], mp.inputs[0]); mp.inputs['Scale'].default_value = (1 / d['tile'],) * 3
    def im(k):
        t = N('ShaderNodeTexImage'); t.image = bpy.data.images.load(f'{LIB}/{nm}_{k}.jpg', check_existing=True); L(mp.outputs[0], t.inputs[0]); return t
    c, n = im('col'), im('nrm'); n.image.colorspace_settings.name = 'Non-Color'
    mu = N('ShaderNodeVectorMath'); mu.operation = 'MULTIPLY'; mu.inputs[1].default_value = d['mul']; L(c.outputs[0], mu.inputs[0])
    vc = N('ShaderNodeVertexColor'); vc.layer_name = 'Color'; sp = N('ShaderNodeSeparateColor'); L(vc.outputs[0], sp.inputs[0])
    # the same wear response as the game: edges lighten, cavities take dirt, ao darkens
    e = N('ShaderNodeMath'); e.operation = 'MULTIPLY_ADD'; e.inputs[1].default_value = 0.35; e.inputs[2].default_value = 1; L(sp.outputs[1], e.inputs[0])
    q = N('ShaderNodeMath'); q.operation = 'MULTIPLY_ADD'; q.inputs[1].default_value = -0.45; q.inputs[2].default_value = 1; L(sp.outputs[2], q.inputs[0])
    r = N('ShaderNodeMath'); r.operation = 'MULTIPLY'; L(e.outputs[0], r.inputs[0]); L(q.outputs[0], r.inputs[1])
    s = N('ShaderNodeVectorMath'); s.operation = 'SCALE'; L(mu.outputs[0], s.inputs[0]); L(r.outputs[0], s.inputs['Scale']); L(s.outputs[0], p.inputs['Base Color'])
    nm_ = N('ShaderNodeNormalMap'); L(n.outputs[0], nm_.inputs[1]); L(nm_.outputs[0], p.inputs['Normal'])


def mat(m):
    if m.name.split('.')[0][2:] in TEXD and m.name.startswith('M_'):
        return libmat(m, m.name.split('.')[0][2:])
    if m.name.split('.')[0] not in COL or any(n.type == 'TEX_IMAGE' for n in (m.node_tree.nodes if m.node_tree else [])):
        return
    a, c, s, bu, ro, me = COL[m.name.split('.')[0]]
    m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); N = nt.nodes.new; L = nt.links.new
    o = N('ShaderNodeOutputMaterial'); p = N('ShaderNodeBsdfPrincipled'); L(p.outputs[0], o.inputs[0]); p.inputs['Metallic'].default_value = me
    uv = N('ShaderNodeUVMap'); mp = N('ShaderNodeMapping'); L(uv.outputs[0], mp.inputs[0])
    nm = m.name.split('.')[0]
    if nm in ('M_bark_banyan', 'M_wood_old', 'M_thatch'):
        mp.inputs['Scale'].default_value = (1, 0.10 if nm != 'M_bark_banyan' else 0.22, 1)
    n1 = N('ShaderNodeTexNoise'); n1.inputs['Scale'].default_value = s; n1.inputs['Detail'].default_value = 7; n1.inputs['Roughness'].default_value = 0.62; L(mp.outputs[0], n1.inputs['Vector'])
    n2 = N('ShaderNodeTexNoise'); n2.inputs['Scale'].default_value = 0.6; n2.inputs['Detail'].default_value = 4
    r = N('ShaderNodeMapRange'); r.inputs[1].default_value = 0.32; r.inputs[2].default_value = 0.68; L(n1.outputs[0], r.inputs[0])
    mx = N('ShaderNodeMix'); mx.data_type = 'RGBA'; L(r.outputs[0], mx.inputs[0]); mx.inputs[6].default_value = (*c, 1); mx.inputs[7].default_value = (*a, 1)
    vc = N('ShaderNodeVertexColor'); vc.layer_name = 'Color'; sp = N('ShaderNodeSeparateColor'); L(vc.outputs[0], sp.inputs[0])
    m2 = N('ShaderNodeMix'); m2.data_type = 'RGBA'; m2.inputs[7].default_value = (*(min(1, v * 1.5 + 0.03) for v in a), 1); L(mx.outputs[2], m2.inputs[6])
    ew = N('ShaderNodeMath'); ew.operation = 'MULTIPLY'; ew.inputs[1].default_value = 0.55; L(sp.outputs[1], ew.inputs[0]); L(ew.outputs[0], m2.inputs[0])
    m3 = N('ShaderNodeMix'); m3.data_type = 'RGBA'; m3.inputs[7].default_value = (*(v * 0.35 for v in c), 1); L(m2.outputs[2], m3.inputs[6])
    dw = N('ShaderNodeMath'); dw.operation = 'MULTIPLY'; dw.inputs[1].default_value = 0.6; L(sp.outputs[2], dw.inputs[0]); L(dw.outputs[0], m3.inputs[0])
    hv = N('ShaderNodeHueSaturation'); r2 = N('ShaderNodeMapRange'); r2.inputs[3].default_value = 0.72; r2.inputs[4].default_value = 1.25; L(n2.outputs[0], r2.inputs[0]); L(r2.outputs[0], hv.inputs['Value']); L(m3.outputs[2], hv.inputs['Color'])
    L(hv.outputs[0], p.inputs['Base Color']); p.inputs['Roughness'].default_value = ro
    bp = N('ShaderNodeBump'); bp.inputs['Strength'].default_value = min(1, bu * 1.4); bp.inputs['Distance'].default_value = 0.02; L(n1.outputs[0], bp.inputs['Height']); L(bp.outputs[0], p.inputs['Normal'])


for m in list(bpy.data.materials):
    mat(m)
    if not m.name.startswith('M_') and m.node_tree and any(n.type == 'TEX_IMAGE' for n in m.node_tree.nodes):          # COLOR_0 is data, not tint
        pb = [n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'][0]
        for im in m.node_tree.nodes:
            if im.type == 'TEX_IMAGE' and im.image and '_col' in im.image.name:
                m.node_tree.links.new(im.outputs[0], pb.inputs['Base Color'])
                if m.name.startswith('leaf_b') or 'cloth' in m.name:
                    m.node_tree.links.new(im.outputs[1], pb.inputs['Alpha'])
    if m.name.startswith('leaf_b') and m.node_tree:         # thin-leaf translucency for the preview
        nt = m.node_tree; p = [n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'][0]; tx = [n for n in nt.nodes if n.type == 'TEX_IMAGE'][0]
        src = p.outputs[0].links[0].to_socket; tr = nt.nodes.new('ShaderNodeBsdfTranslucent'); ad = nt.nodes.new('ShaderNodeMixShader'); ad.inputs[0].default_value = 0.35
        bc = p.inputs['Base Color']
        if bc.links:
            nt.links.new(bc.links[0].from_socket, tr.inputs[0])
        al = p.inputs['Alpha']
        nt.links.new(p.outputs[0], ad.inputs[1]); nt.links.new(tr.outputs[0], ad.inputs[2])
        if al.links:
            tp = nt.nodes.new('ShaderNodeBsdfTransparent'); mm = nt.nodes.new('ShaderNodeMixShader'); nt.links.new(al.links[0].from_socket, mm.inputs[0]); nt.links.new(tp.outputs[0], mm.inputs[1]); nt.links.new(ad.outputs[0], mm.inputs[2]); nt.links.new(mm.outputs[0], src)
        else:
            nt.links.new(ad.outputs[0], src)
keep = set()
for it in items.split(';'):
    f = it.split(':'); nm, lod = f[0], f[1] if len(f) > 1 else '0'
    x, z, ro = ([float(v) for v in f[2].split(',')] + [0, 0, 0])[:3] if len(f) > 2 else (0, 0, 0)
    M = Matrix.Translation(b((x, 0, z))) @ Matrix.Rotation(math.radians(ro), 4, 'Z')
    root = nodes[nm]
    for o in [root] + list(root.children_recursive):
        if o.type != 'MESH' or (f'_LOD{lod}' not in o.name if lod != 'COL' else '_COL' not in o.name):
            continue
        c = bpy.data.objects.new('i_' + o.name, o.data); c.matrix_world = M @ (root.matrix_world.inverted() @ o.matrix_world); sc.collection.objects.link(c); keep.add(c)
for o in list(bpy.data.objects):
    if o not in keep:
        bpy.data.objects.remove(o)
# ground with the ART.md dust
me = bpy.data.meshes.new('gr'); R = 400
me.from_pydata([(-R, -R, 0), (R, -R, 0), (R, R, 0), (-R, R, 0)], [], [(0, 1, 2, 3)]); go = bpy.data.objects.new('gr', me); sc.collection.objects.link(go)
gm = bpy.data.materials.new('M_dust_ground'); COL['M_dust_ground'] = COL['M_dust_ground']; me.uv_layers.new(name='UVMap'); me.materials.append(gm)
gm.use_nodes = True; nt = gm.node_tree; p = nt.nodes['Principled BSDF']; tc = nt.nodes.new('ShaderNodeTexCoord'); n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 0.8; n.inputs['Detail'].default_value = 10; nt.links.new(tc.outputs['Object'], n.inputs['Vector'])
rp = nt.nodes.new('ShaderNodeValToRGB'); rp.color_ramp.elements[0].position = 0.35; rp.color_ramp.elements[1].position = 0.65; rp.color_ramp.elements[0].color = (0.26, 0.19, 0.125, 1); rp.color_ramp.elements[1].color = (0.40, 0.31, 0.21, 1); nt.links.new(n.outputs[0], rp.inputs[0]); nt.links.new(rp.outputs[0], p.inputs['Base Color']); p.inputs['Roughness'].default_value = 0.97
bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = 0.4; bp.inputs['Distance'].default_value = 0.08; nt.links.new(n.outputs[0], bp.inputs['Height']); nt.links.new(bp.outputs[0], p.inputs['Normal'])
# sky and sun
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; nt = w.node_tree; bg = nt.nodes['Background']
ge = nt.nodes.new('ShaderNodeTexCoord'); se = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(ge.outputs['Generated'], se.inputs[0])
rp = nt.nodes.new('ShaderNodeValToRGB'); e = rp.color_ramp.elements; e[0].position = 0.0; e[0].color = (0.55, 0.30, 0.16, 1); e[1].position = 0.55; e[1].color = (0.13, 0.17, 0.32, 1); m = e.new(0.12); m.color = (0.52, 0.36, 0.27, 1); m = e.new(0.28); m.color = (0.27, 0.27, 0.37, 1)
nt.links.new(se.outputs[2], rp.inputs[0]); nt.links.new(rp.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = 1.15
s = bpy.data.lights.new('s', 'SUN'); s.energy = 5.5; s.angle = 0.02; s.color = (1.0, 0.60, 0.30); so = bpy.data.objects.new('s', s); sc.collection.objects.link(so)
az, el = math.radians(saz), math.radians(sel)
d = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))   # kit azimuth: 0 = +Z (south), 90 = +X
so.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
c = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', c); sc.collection.objects.link(co); sc.camera = co; c.angle = math.radians(fov); c.clip_end = 2000
co.location = b(cam[:3]); co.rotation_euler = (b(cam[3:6]) - co.location).to_track_quat('-Z', 'Y').to_euler()
sc.render.engine = 'CYCLES'; sc.cycles.samples = spp; sc.cycles.use_adaptive_sampling = True; sc.cycles.adaptive_threshold = 0.03; sc.cycles.use_denoising = True; sc.cycles.max_bounces = 4; sc.cycles.diffuse_bounces = 2; sc.cycles.transparent_max_bounces = 24; sc.cycles.caustics_reflective = False
sc.render.resolution_x, sc.render.resolution_y = W, H; sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'; sc.view_settings.exposure = float(os.environ.get('EXPO', '0.25'))
sc.render.filepath = os.path.abspath(out); sc.render.image_settings.file_format = 'PNG'
bpy.ops.render.render(write_still=True)
