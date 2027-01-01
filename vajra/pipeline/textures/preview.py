"""Contact sheet renders (Cycles): sphere + plane + tilted slab per material.  tools/bl.sh pipeline/textures/preview.py -- <srcDir> <outDir> <samples> <hdri> name:tile ..."""
import bpy, sys, os, math
a = sys.argv[sys.argv.index('--') + 1:]; SRC, OUT, SPP, HDR = a[0], a[1], int(a[2]), a[3]
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = SPP; sc.cycles.use_denoising = True; sc.render.resolution_x = sc.render.resolution_y = 512; sc.cycles.max_bounces = 5
sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'; sc.render.image_settings.file_format = 'JPEG'; sc.render.image_settings.quality = 92
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; nt = w.node_tree; bg = nt.nodes['Background']
e = nt.nodes.new('ShaderNodeTexEnvironment'); e.image = bpy.data.images.load(os.path.join(bpy.utils.resource_path('LOCAL'), 'datafiles/studiolights/world', HDR)); nt.links.new(e.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = .55
sun = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); sun.data.energy = 3.6; sun.data.angle = .02; sun.data.color = (1, .86, .68); sun.rotation_euler = (math.radians(58), math.radians(6), math.radians(-52)); sc.collection.objects.link(sun)
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); cam.location = (0, -4.6, 1.75); cam.rotation_euler = (math.radians(76), 0, 0); cam.data.lens = 52; sc.collection.objects.link(cam); sc.camera = cam
bpy.ops.mesh.primitive_uv_sphere_add(segments=128, ring_count=64, radius=.8, location=(-.45, .1, .8)); sph = bpy.context.object; bpy.ops.object.shade_smooth()
bpy.ops.mesh.primitive_plane_add(size=8, location=(0, 1, 0)); pl = bpy.context.object
bpy.ops.mesh.primitive_plane_add(size=1.5, location=(.98, .45, .72), rotation=(math.radians(80), 0, math.radians(-24))); slab = bpy.context.object
def scale(o, u, v):
    d = o.data.uv_layers[0].data; base = o.get('b') or None
    if 'k' not in o: o['k'] = (1.0, 1.0)
    k = o['k']; f = (u / k[0], v / k[1])
    for l in d: l.uv = (l.uv[0] * f[0], l.uv[1] * f[1])
    o['k'] = (u, v)
for spec in a[4:]:
    name, tile = spec.split(':'); m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; tc = nt.nodes.new('ShaderNodeUVMap')
    def tex(s, data):
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(f'{SRC}/{name}_{s}.png'); t.image.colorspace_settings.name = 'Non-Color' if data else 'sRGB'; nt.links.new(tc.outputs[0], t.inputs[0]); return t
    c, n, r = tex('col', 0), tex('nrm', 1), tex('arm', 1); sep = nt.nodes.new('ShaderNodeSeparateColor'); nm = nt.nodes.new('ShaderNodeNormalMap')
    mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = .6; L = nt.links.new  # some AO, as the game shows it in ambient
    L(r.outputs[0], sep.inputs[0]); L(c.outputs[0], mx.inputs[6]); L(sep.outputs[0], mx.inputs[7]); L(mx.outputs[2], b.inputs['Base Color']); L(sep.outputs[1], b.inputs['Roughness']); L(sep.outputs[2], b.inputs['Metallic']); L(n.outputs[0], nm.inputs['Color']); L(nm.outputs[0], b.inputs['Normal'])
    for o in (sph, pl, slab): o.data.materials.clear(); o.data.materials.append(m)
    # the whole set shows about 2.4 tiles across the sphere so every material is judged at its own scale
    scale(sph, 3, 1.5); scale(pl, 5, 5); scale(slab, 1, 1)
    sc.render.filepath = f'{OUT}/{name}.jpg'; bpy.ops.render.render(write_still=True); bpy.data.materials.remove(m)
    for i in list(bpy.data.images):
        if i.name.startswith(name): bpy.data.images.remove(i)
