"""tools/bl.sh pipeline/bosses/look.py -- posed.npz out.png [boss=yantra] [tex=dir/boss] [az=25] [el=4] [dist=9] [at=0,2.6,0] [lens=50] [size=900x1100] [spp=48] [clay=1] [mood=night|dusk|studio]
A posed boss in the light of its arena."""
import bpy, sys, math, os, numpy as np
from mathutils import Vector, Matrix
A = sys.argv[sys.argv.index('--') + 1:]; src, out = A[:2]; K = dict(a.split('=', 1) for a in A[2:]); g = lambda k, d: type(d)(K.get(k, d)); boss = g('boss', 'yantra'); mood = g('mood', 'night'); W, H = (int(x) for x in g('size', '900x1100').split('x'))
bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene; S.render.engine = 'CYCLES'; S.cycles.device = 'CPU'; S.cycles.samples = g('spp', 48); S.cycles.use_denoising = True; S.render.resolution_x, S.render.resolution_y = W, H; S.view_settings.view_transform = 'AgX'; S.view_settings.look = 'AgX - Medium High Contrast'; S.view_settings.exposure = g('ev', .0); S.cycles.max_bounces = 6; S.cycles.sample_clamp_indirect = 6; S.cycles.volume_step_rate = 4
z = np.load(src); tex = g('tex', ''); yz = lambda V: np.stack([V[:, 0], -V[:, 2], V[:, 1]], 1)
EMI = {'furnace_slag': ((1, .30, .05), 14), 'seam_slag': ((1, .26, .05), 9), 'eye': ((1, .46, .14), 16), 'kiln_hot': ((1, .46, .16), 16), 'ember_crack': ((1, .25, .05), 7), **{f'gem_{i}': ((1, .42, .12), 9) for i in (1, 2, 3)}, **{f'clasp_{i}': ((.35, .85, 1), 5) for i in (1, 2, 3)}}
def image(p, srgb): im = bpy.data.images.load(p, check_existing=True); im.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'; return im
def material(k):
    m = bpy.data.materials.new(k); m.use_nodes = True; N = m.node_tree.nodes; L = m.node_tree.links; b = N['Principled BSDF']; T = lambda p, s: (lambda n: (setattr(n, 'image', image(p, s)), n)[1])(N.new('ShaderNodeTexImage'))
    if g('clay', 0): b.inputs['Base Color'].default_value = (.30, .28, .26, 1); b.inputs['Roughness'].default_value = .55
    elif k in EMI:
        c, e = EMI[k]; b.inputs['Base Color'].default_value = (.02, .01, .005, 1); b.inputs['Emission Color'].default_value = (*c, 1); b.inputs['Emission Strength'].default_value = e; p = f'{tex}_{k}.png'
        if tex and os.path.exists(p): t = T(p, True); L.new(t.outputs[0], b.inputs['Emission Color'])
    elif tex and os.path.exists(f'{tex}_{"col" if k == "body" else k + "_col"}.png'):
        q = tex if k == 'body' else f'{tex}_{k}'; c = T(f'{q}_col.png', True); n = T(f'{q}_nrm.png', False); o = T(f'{q}_orm.png', False); s = N.new('ShaderNodeSeparateColor'); L.new(o.outputs[0], s.inputs[0]); mx = N.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs['Factor'].default_value = .5; L.new(c.outputs[0], mx.inputs['A']); L.new(s.outputs[0], mx.inputs['B']); L.new(mx.outputs['Result'], b.inputs['Base Color']); L.new(s.outputs[1], b.inputs['Roughness']); L.new(s.outputs[2], b.inputs['Metallic']); nm = N.new('ShaderNodeNormalMap'); L.new(n.outputs[0], nm.inputs['Color']); L.new(nm.outputs[0], b.inputs['Normal'])
        if c.image.channels == 4 and k != 'body': L.new(c.outputs[1], b.inputs['Alpha'])
    else: b.inputs['Base Color'].default_value = (.30, .19, .10, 1) if boss == 'yantra' else (.34, .25, .18, 1); b.inputs['Metallic'].default_value = 1. if boss == 'yantra' else 0.; b.inputs['Roughness'].default_value = .42 if boss == 'yantra' else .85
    return m
for k in sorted({f.split('|')[0] for f in z.files}):
    V, I = yz(z[k + '|V']), z[k + '|I']; me = bpy.data.meshes.new(k); me.from_pydata(V.tolist(), [], I.tolist()); me.polygons.foreach_set('use_smooth', np.ones(len(I), bool))
    if k + '|UV' in z.files: uv = z[k + '|UV'][I.reshape(-1)].astype('f4').copy(); uv[:, 1] = 1 - uv[:, 1]; l = me.uv_layers.new(); l.data.foreach_set('uv', uv.reshape(-1))
    me.update(); ob = bpy.data.objects.new(k, me); me.materials.append(material(k)); S.collection.objects.link(ob)
    if k in ('body', 'M_trim_bronze'): md = ob.modifiers.new('w', 'WEIGHTED_NORMAL') if False else None
bpy.ops.mesh.primitive_plane_add(size=60); f = bpy.context.object; m = bpy.data.materials.new('floor'); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; N = m.node_tree.nodes; L = m.node_tree.links; nz = N.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 1.2; nz.inputs['Detail'].default_value = 9; cr = N.new('ShaderNodeValToRGB'); L.new(nz.outputs[0], cr.inputs[0]); cr.color_ramp.elements[0].color = (.18, .18, .18, 1); cr.color_ramp.elements[1].color = (.75, .75, .75, 1); cr.color_ramp.elements[0].position = .4; cr.color_ramp.elements[1].position = .62; L.new(cr.outputs[0], b.inputs['Roughness']); b.inputs['Base Color'].default_value = (.055, .050, .045, 1) if mood != 'studio' else (.3, .3, .3, 1); f.data.materials.append(m)
def light(t, pos, col, e, size=1., aim=(0, 0, 2.5), **k): l = bpy.data.lights.new('l', t); l.energy = e; l.color = col; (setattr(l, 'shape', 'DISK'), setattr(l, 'size', size)) if t == 'AREA' else setattr(l, 'shadow_soft_size', size) if t != 'SUN' else setattr(l, 'angle', size); o = bpy.data.objects.new('l', l); o.location = pos; o.rotation_euler = (Vector(aim) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler(); S.collection.objects.link(o); return o
w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; bg = w.node_tree.nodes['Background']
WN = w.node_tree.nodes; gr = WN.new('ShaderNodeTexGradient'); tc = WN.new('ShaderNodeTexCoord'); mp = WN.new('ShaderNodeMapping'); mp.inputs['Rotation'].default_value = (0, math.radians(90), 0); mp.inputs['Location'].default_value = (.5, 0, 0); mp.inputs['Scale'].default_value = (.5, .5, .5); ra = WN.new('ShaderNodeValToRGB'); wl = w.node_tree.links; wl.new(tc.outputs['Generated'], mp.inputs[0]); wl.new(mp.outputs[0], gr.inputs[0]); wl.new(gr.outputs[0], ra.inputs[0]); wl.new(ra.outputs[0], bg.inputs[0])
e0, e1 = ra.color_ramp.elements[0], ra.color_ramp.elements[1]
H_ = 5. if boss == 'yantra' else 3.4
if mood == 'night':                                                     # deep night in the sunken city: silver-teal moon through the shaft, fire bowls, slag
    e0.color = (.030, .050, .060, 1); e1.color = (.004, .006, .008, 1); bg.inputs[1].default_value = 1.
    light('SPOT', (-4.5, 7, 13), (.62, .86, 1.), 5200 * g('moon', 1.), .6, (0, 0, H_ * .6)).data.spot_size = .8
    for x, y, e in ((4.6, -3.2, 620), (-5.2, -2.6, 420), (3.5, 5.0, 520), (-4.0, 5.5, 300)): light('POINT', (x, y, 1.5), (1, .47, .16), e, .35)
elif mood == 'dusk':                                                   # blue hour over the dry stepwell, hundreds of small lamps
    e0.color = (.10, .15, .26, 1); e1.color = (.030, .055, .13, 1); bg.inputs[1].default_value = 1.1
    light('AREA', (-7, 5, 7), (.55, .72, 1.), 900, 5, (0, 0, H_ * .6)); light('AREA', (6, 7, 2.), (1, .55, .28), 260, 3, (0, 0, H_ * .55)); rs = np.random.default_rng(4)
    for i in range(34): a = rs.uniform(0, 6.28); r = rs.uniform(3.2, 6.); light('POINT', (r * math.sin(a), r * math.cos(a), .12 + .5 * rs.random()), (1, .45, .14), 26, .05)
else: e0.color = (.5, .5, .52, 1); e1.color = (.75, .78, .82, 1); bg.inputs[1].default_value = .6; light('AREA', (-5, -6, 8), (1, .96, .9), 1100, 4, (0, 0, H_ * .55)); light('AREA', (6, 3, 5), (.7, .82, 1), 500, 3, (0, 0, H_ * .55))
if g('fog', 0.): v = bpy.data.materials.new('fog'); v.use_nodes = True; n = v.node_tree; n.nodes.remove(n.nodes['Principled BSDF']); sc = n.nodes.new('ShaderNodeVolumeScatter'); sc.inputs['Density'].default_value = g('fog', 0.); sc.inputs['Anisotropy'].default_value = .5; n.links.new(sc.outputs[0], n.nodes['Material Output'].inputs['Volume']); bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 8)); bpy.context.object.scale = (40, 40, 16); bpy.context.object.data.materials.append(v)
at = Vector([float(x) for x in K.get('at', f'0,{H_ * .52},0').split(',')]); at = Vector((at.x, -at.z, at.y)); az, el, d = math.radians(g('az', 25.)), math.radians(g('el', 4.)), g('dist', 9.); cam = bpy.data.cameras.new('c'); cam.lens = g('lens', 50.); co = bpy.data.objects.new('c', cam); S.collection.objects.link(co); co.location = at + d * Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el))); co.location.z = max(.15, co.location.z); co.rotation_euler = (at - co.location).to_track_quat('-Z', 'Y').to_euler(); S.camera = co; cam.dof.use_dof = False
S.render.image_settings.file_format = 'PNG'; S.render.filepath = os.path.abspath(out); bpy.ops.render.render(write_still=True); print('LOOK', out)
