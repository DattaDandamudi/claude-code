"""Cycles previews with stand-in materials.  run.sh preview.py mode=baori cam=x,y,z,tx,ty,tz out=/tmp/x.png [res=960x540] [spp=32] [light=dusk|day|moon|storm] [only=a,b] [lod=0] [lens=28]"""
import sys, os, json; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *
A = dict(a.split('=', 1) for a in sys.argv[sys.argv.index('--') + 1:]); HERE = os.path.dirname(os.path.abspath(__file__)); LOD = A.get('lod', '0'); MATS = json.load(open(HERE + '/../../assets/textures/materials.json'))['materials']
def look(full):
    m = preview_mat(full); name = full.split('.')[0]; nt = m.node_tree; nt.nodes.clear(); N = nt.nodes.new; L = nt.links.new; out = N('ShaderNodeOutputMaterial'); b = N('ShaderNodeBsdfPrincipled'); L(b.outputs[0], out.inputs[0])
    base = dict(M_sandstone_red=(.36, .155, .085), M_sandstone_blocks=(.34, .165, .095), M_trim_red=(.38, .17, .095), M_gneiss_cliff=(.15, .145, .14), M_schist_carved=(.135, .14, .145), M_trim_granite=(.15, .15, .155), M_bronze_aged=(.28, .19, .09), M_rock_scree=(.2, .18, .16)).get(name, (.3, .3, .3))
    uv = N('ShaderNodeUVMap'); geo = N('ShaderNodeNewGeometry'); obj = N('ShaderNodeObjectInfo'); key = name[2:]; T = SCRATCH + '/tex/'; tile = MATS.get(key, {}).get('tile', 2.) if 'trim' not in key else 1.
    mp = N('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1 / tile,) * 3; L(uv.outputs[0], mp.inputs['Vector']); avg = MATS.get(key, {}).get('avg', {}).get('col', base)
    def img(f, cs):
        im = bpy.data.images.load(f, check_existing=True); im.colorspace_settings.name = cs; t = N('ShaderNodeTexImage'); t.image = im; L(mp.outputs[0], t.inputs[0]); return t
    n1 = N('ShaderNodeTexNoise'); n1.inputs['Scale'].default_value = .5; n1.inputs['Detail'].default_value = 6; L(geo.outputs['Position'], n1.inputs['Vector']); r = N('ShaderNodeValToRGB'); r.color_ramp.elements[0].position = .3; r.color_ramp.elements[1].position = .72; r.color_ramp.elements[0].color = (.72, .72, .74, 1); r.color_ramp.elements[1].color = (1.2, 1.16, 1.1, 1); L(n1.outputs[0], r.inputs[0])
    if os.path.exists(T + key + '_col.png'): colr = img(T + key + '_col.png', 'sRGB').outputs[0]
    else: rg = N('ShaderNodeRGB'); rg.outputs[0].default_value = (*avg, 1); colr = rg.outputs[0]
    base = avg; mx = N('ShaderNodeMixRGB'); mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 1; L(colr, mx.inputs[1]); L(r.outputs[0], mx.inputs[2]); colr = mx.outputs[0]
    if os.path.exists(T + key + '_nrm.png') and 'trim' not in key: nn = N('ShaderNodeNormalMap'); L(img(T + key + '_nrm.png', 'Non-Color').outputs[0], nn.inputs['Color']); nrm = nn.outputs[0]
    else: fine = N('ShaderNodeTexNoise'); fine.inputs['Scale'].default_value = 14; fine.inputs['Detail'].default_value = 10; L(geo.outputs['Position'], fine.inputs['Vector']); bump = N('ShaderNodeBump'); bump.inputs['Strength'].default_value = .5; bump.inputs['Distance'].default_value = .02; L(fine.outputs[0], bump.inputs['Height']); nrm = bump.outputs[0]
    if name == 'M_sandstone_blocks' and not os.path.exists(T + key + '_col.png'):
        br = N('ShaderNodeTexBrick'); br.inputs['Scale'].default_value = 1; br.inputs['Brick Width'].default_value = .8; br.inputs['Row Height'].default_value = .4; br.inputs['Mortar Size'].default_value = .012; br.inputs['Color1'].default_value = (.75, .75, .75, 1); br.inputs['Color2'].default_value = (1.1, 1.05, 1, 1); br.inputs['Mortar'].default_value = (.35, .33, .3, 1); L(uv.outputs[0], br.inputs[0])
        mx = N('ShaderNodeMixRGB'); mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 1; L(colr, mx.inputs[1]); L(br.outputs[0], mx.inputs[2]); colr = mx.outputs[0]; b2 = N('ShaderNodeBump'); b2.invert = True; b2.inputs['Strength'].default_value = .8; b2.inputs['Distance'].default_value = .02; L(br.outputs['Fac'], b2.inputs['Height']); L(nrm, b2.inputs['Normal']); nrm = b2.outputs[0]
    if 'trim' in name: t = img(T + 'trim_height.png', 'Non-Color'); b2 = N('ShaderNodeBump'); b2.inputs['Strength'].default_value = 1; b2.inputs['Distance'].default_value = .06; L(t.outputs[0], b2.inputs['Height']); L(nrm, b2.inputs['Normal']); nrm = b2.outputs[0]
    at = N('ShaderNodeVertexColor'); at.layer_name = 'Col'; sp = N('ShaderNodeSeparateColor'); L(at.outputs[0], sp.inputs[0])
    e = N('ShaderNodeMixRGB'); e.inputs[2].default_value = (*[min(1, c * 2.1 + .03) for c in base], 1); k = N('ShaderNodeMath'); k.operation = 'MULTIPLY'; k.inputs[1].default_value = .55; L(sp.outputs[1], k.inputs[0]); L(k.outputs[0], e.inputs[0]); L(colr, e.inputs[1])
    dd = N('ShaderNodeMixRGB'); dd.inputs[2].default_value = (base[0] * .14, base[1] * .22, base[2] * .2, 1); k = N('ShaderNodeMath'); k.operation = 'MULTIPLY'; k.inputs[1].default_value = .85; L(sp.outputs[2], k.inputs[0]); L(k.outputs[0], dd.inputs[0]); L(e.outputs[0], dd.inputs[1])
    ti = N('ShaderNodeMixRGB'); ti.blend_type = 'MULTIPLY'; ti.inputs[0].default_value = 1; L(dd.outputs[0], ti.inputs[1]); L(obj.outputs['Color'], ti.inputs[2])
    if A.get('data'): cc = N('ShaderNodeEmission'); L(at.outputs[0], cc.inputs[0]); L(cc.outputs[0], out.inputs[0])
    L(ti.outputs[0], b.inputs['Base Color']); b.inputs['Roughness'].default_value = .82; b.inputs['Specular IOR Level'].default_value = .4; L(nrm, b.inputs['Normal'])
    if name == 'M_bronze_aged': b.inputs['Metallic'].default_value = .9; b.inputs['Roughness'].default_value = .45
    if A.get('clay'): nt.links.remove(b.inputs['Base Color'].links[0]); b.inputs['Base Color'].default_value = (.5, .5, .5, 1)
reset(); src = {}; emp = {}
for f in sorted(os.listdir(SCRATCH)):
    if f.startswith('part_') and f.endswith('.blend'):
        with bpy.data.libraries.load(SCRATCH + '/' + f) as (a, b): b.objects = [o for o in a.objects if o.endswith('_LOD' + LOD) or '.lamp.' in o or '.fx.' in o or ('_COL' in o and A.get('col'))]
        for o in b.objects:
            if '.lamp.' in o.name: emp.setdefault(o.name.split('.')[0], []).append(o)
            elif '_LOD' in o.name: src.setdefault(o.name.split('_LOD')[0], o)
            if '_COL' in o.name and A.get('col'): src[o.name[:-4]] = o
sc = bpy.context.scene; asm = json.load(open(HERE + '/assembly.json')); mode = A.get('mode', 'baori'); only = A.get('only', '').split(',') if A.get('only') else None; miss = set(); lamps = []
if mode in ('baori', 'summit'): items = asm[mode]
elif mode == 'pieces': xs = 0; items = []; \
    [items.append(dict(piece=n.split('@')[0], pos=[float(v) for v in (n.split('@')[1].split('/') if '@' in n else (0, 0, 0))], rotY=float(A.get('ry', 0)))) for n in only]
for it in items:
    n = it['piece']
    if only and mode != 'pieces' and not any(n.startswith(k) for k in only): continue
    if n not in src: miss.add(n); continue
    p = it['pos']; c = (0, 0, -185) if mode == 'baori' else (0, 60, -560) if mode == 'summit' else (0, 0, 0); q = [p[i] - c[i] for i in range(3)]
    o = bpy.data.objects.new(n, src[n].data); o.matrix_world = bmat(q, it['rotY']); o.color = (*it.get('tint', [1, 1, 1]), 1); sc.collection.objects.link(o)
    for e in emp.get(n, []): lamps.append((o.matrix_world @ e.location, n))
if miss: print('missing pieces', sorted(miss))
for m in list(bpy.data.materials): look(m.name)
if mode == 'summit' or A.get('ground'):
    me = bpy.data.meshes.new('gr'); s = 90; me.from_pydata([(-s, -s, 0), (s, -s, 0), (s, s, 0), (-s, s, 0)], [], [(0, 1, 2, 3)]); me.materials.append(preview_mat('M_rock_scree')); look('M_rock_scree'); o = bpy.data.objects.new('gr', me); o.location.z = -.02; sc.collection.objects.link(o)
if mode == 'baori':
    me = bpy.data.meshes.new('gr'); v = []; f = []
    for a, b, c_, d in ((-90, 90, 32, 90), (-90, 90, -90, -32), (-90, -32, -32, 32), (32, 90, -32, 32)): k = len(v); v += [(a, c_, 0), (b, c_, 0), (b, d, 0), (a, d, 0)]; f.append((k, k + 1, k + 2, k + 3))
    me.from_pydata(v, [], f); mm = bpy.data.materials.new('gr'); mm.use_nodes = True; mm.node_tree.nodes['Principled BSDF'].inputs[0].default_value = (.2, .13, .08, 1); me.materials.append(mm); sc.collection.objects.link(bpy.data.objects.new('gr', me))
    if A.get('water', '1') == '1': me = bpy.data.meshes.new('w'); s = 7.3; z = -24 + .12; me.from_pydata([(-s, -s, z), (s, -s, z), (s, s, z), (-s, s, z)], [], [(0, 1, 2, 3)]); mm = bpy.data.materials.new('w'); mm.use_nodes = True; p_ = mm.node_tree.nodes['Principled BSDF']; p_.inputs[0].default_value = (.004, .006, .006, 1); p_.inputs['Roughness'].default_value = .03; me.materials.append(mm); sc.collection.objects.link(bpy.data.objects.new('w', me))
light = A.get('light', 'day'); w = sc.world; w.use_nodes = True; bg = w.node_tree.nodes.get('Background') or w.node_tree.nodes.new('ShaderNodeBackground')
if not w.node_tree.nodes.get('World Output'): wo = w.node_tree.nodes.new('ShaderNodeOutputWorld'); w.node_tree.links.new(bg.outputs[0], wo.inputs[0])
sun = bpy.data.lights.new('sun', 'SUN'); so = bpy.data.objects.new('sun', sun); sc.collection.objects.link(so); az, el = [float(v) for v in A.get('sun', '140,38').split(',')]
d = Vector((math.sin(math.radians(az)) * math.cos(math.radians(el)), math.cos(math.radians(az)) * math.cos(math.radians(el)), math.sin(math.radians(el)))); so.rotation_euler = d.to_track_quat('Z', 'Y').to_euler(); sun.angle = .01
S_ = dict(day=((.45, .58, .85), .55, 4.2, (1, .93, .82)), dusk=((.18, .26, .52), .35, 1.1, (.62, .74, 1)), moon=((.05, .08, .16), .4, 1.2, (.6, .75, 1)), storm=((.30, .33, .42), .5, 2.2, (1, .82, .66)))[light]
bg.inputs[0].default_value = (*S_[0], 1); bg.inputs[1].default_value = S_[1]; sun.energy = S_[2]; sun.color = S_[3]
if A.get('lamps', '1' if light in ('dusk', 'moon') else '0') == '1':
    em = bpy.data.materials.new('em'); em.use_nodes = True; em.cycles.emission_sampling = 'NONE'; p_ = em.node_tree.nodes['Principled BSDF']; p_.inputs['Emission Color'].default_value = (1, .5, .15, 1); p_.inputs['Emission Strength'].default_value = 60; bpy.ops.mesh.primitive_ico_sphere_add(radius=.05); ico = bpy.context.object.data; ico.materials.append(em); bpy.data.objects.remove(bpy.context.object)
    li = bpy.data.lights.new('dy', 'POINT'); li.energy = 26; li.color = (1, .52, .2); li.shadow_soft_size = .04
    for q_, (p, n) in enumerate(lamps): 
        for dt in ((ico, li) if q_ % 3 == 0 else (ico,)): o = bpy.data.objects.new('d', dt); o.location = p + Vector((0, 0, .09)); sc.collection.objects.link(o)
cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); cam.lens = float(A.get('lens', 28)); cam.clip_end = 500; sc.camera = co
rx, ry = map(int, A.get('res', '960x540').split('x')); sc.render.resolution_x, sc.render.resolution_y = rx, ry; sc.render.engine = 'CYCLES'; sc.cycles.samples = int(A.get('spp', 24)); sc.cycles.use_denoising = True; sc.cycles.max_bounces = 3; sc.cycles.use_adaptive_sampling = True; sc.cycles.adaptive_threshold = .05; sc.view_settings.view_transform = 'AgX' if not A.get('data') else 'Raw'; sc.view_settings.look = 'None'; sc.view_settings.exposure = float(A.get('exp', 0)); 
for k, cs in enumerate(A['cam'].split(';')):  # several cameras: cam=a;b;c out=x.png -> x.png x_1.png x_2.png, a 7th number is the lens
    c = [float(v) for v in cs.split(',')]; co.location = (c[0], -c[2], c[1]); t = Vector((c[3], -c[5], c[4])); co.rotation_euler = (t - co.location).to_track_quat('-Z', 'Y').to_euler(); cam.lens = c[6] if len(c) > 6 else float(A.get('lens', 28)); f = A['out'] if k == 0 else A['out'].replace('.png', f'_{k}.png'); sc.render.filepath = f; bpy.ops.render.render(write_still=True); print('saved', f, flush=True)
