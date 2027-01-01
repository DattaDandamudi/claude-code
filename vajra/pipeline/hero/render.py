"""Cycles portraits.  python3 render.py name Clip@t|pose cam[,cam] [weapon=asthi|vajra] [s=900x1200] [spp=96]  (dumps posed meshes, then runs itself in Blender through tools/bl.sh)"""
import sys, os, json
try: import bpy; IN = True
except ImportError: IN = False
if not IN:
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import look_final as LF, subprocess, pickle; from geo import *
    nm, pose, cams = sys.argv[1:4]; kw = dict(a.split('=') for a in sys.argv[4:]); parts, rig = LF.load(); A = rig.poseM(); M = A; out = {}; meta = []
    if '@' in pose: c, t = pose.split('@'); M = rig.clipM(c, float(t))
    for i, p in enumerate(parts):
        f = tris(p.F)[0]; n = p.meta.get('n'); n = vnormals(p.V, f) if n is None else n; v = p.V
        if '@' in pose: v, n = unskin(v, p.W, A, n); v, n = skin(v, p.W, M, n)
        out.update({f'v{i}': v.astype('f4'), f'n{i}': n.astype('f4'), f'f{i}': f.astype('i4'), f't{i}': p.atlas.astype('f4'), f'c{i}': p.col.astype('f4')}); meta.append(dict(name=p.name, mat=p.mat))
    if 'weapon' in kw:
        W = pickle.load(open(S + '/vajra.pkl', 'rb')); ps = {'asthi': W[0], 'vajra': W[1] + W[2]}[kw['weapon']]; j = rig.ix['socket_hand_R']; H = M[j] @ M4(rig.restR[j], rig.restP[j]); kw['grip'] = H[:3, 3].tolist()
        for q in ps:
            i = len(meta); v = q.V[:, [0, 2, 1]] * [1, 1, -1]; n = q.meta['n'][:, [0, 2, 1]] * [1, 1, -1]; out.update({f'v{i}': (v @ H[:3, :3].T + H[:3, 3]).astype('f4'), f'n{i}': (n @ H[:3, :3].T).astype('f4'), f'f{i}': tris(q.F)[0].astype('i4'), f't{i}': q.atlas.astype('f4'), f'c{i}': np.ones((len(v), 3), 'f4')}); meta.append(dict(name=q.name, mat='w_' + ('glow' if q.mat == 'glow' else kw['weapon'])))
    F = f'{S}/render_{nm}'; np.savez(F + '.npz', **out); json.dump(dict(meta=meta, cams=cams.split(','), size=[int(x) for x in kw.get('s', '900x1200').split('x')], spp=int(kw.get('spp', 96)), out=f'{S}/r/cy_{nm}', S=S, grip=kw.get('grip'), lo=float(min(v.min(0)[2] for k, v in out.items() if k[0] == 'v'))), open(F + '.json', 'w')); sys.exit(subprocess.call([ROOT + '/tools/bl.sh', os.path.abspath(__file__), '--', F]))
import numpy as np, math; from mathutils import Vector
F = sys.argv[-1]; J = json.load(open(F + '.json')); D = np.load(F + '.npz'); S = J['S']; bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; mats = {}
def mat(m):
    if m in mats: return mats[m]
    M = bpy.data.materials.new(m); M.use_nodes = True; N, K = M.node_tree.nodes, M.node_tree.links; b = N['Principled BSDF']; f = {'braid': 'hair'}.get(m, m)
    def im(k, srgb): p = f'{S}/tex/{f}_{k}.png'; n = N.new('ShaderNodeTexImage'); n.image = bpy.data.images.load(p, check_existing=True); n.image.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'; return n
    c = im('col', True); vc = N.new('ShaderNodeVertexColor'); vc.layer_name = 'Col'; mx = N.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 1; K.new(c.outputs[0], mx.inputs[6]); K.new(vc.outputs[0], mx.inputs[7]); K.new(mx.outputs[2], b.inputs['Base Color'])
    if m in ('hair', 'lash'): K.new(c.outputs[1], b.inputs['Alpha'])
    if os.path.exists(f'{S}/tex/{f}_orm.png') and m != 'mouth': o = im('orm', False); s = N.new('ShaderNodeSeparateColor'); K.new(o.outputs[0], s.inputs[0]); K.new(s.outputs[1], b.inputs['Roughness']); m in ('leather', 'w_asthi', 'w_vajra') and K.new(s.outputs[2], b.inputs['Metallic'])
    else: b.inputs['Roughness'].default_value = .4
    if os.path.exists(f'{S}/tex/{f}_nrm.png') and m not in ('eye', 'lash', 'mouth'): n = im('nrm', False); q = N.new('ShaderNodeNormalMap'); K.new(n.outputs[0], q.inputs['Color']); K.new(q.outputs[0], b.inputs['Normal'])
    if m in ('hair', 'braid'): b.inputs['Specular IOR Level'].default_value = .28
    if m == 'skin': b.inputs['Subsurface Weight'].default_value = .18; b.inputs['Subsurface Radius'].default_value = (1, .35, .18); b.inputs['Subsurface Scale'].default_value = .006
    if m == 'eye': b.inputs['Coat Weight'].default_value = 1; b.inputs['Coat Roughness'].default_value = .02
    if m == 'w_glow': e = N.new('ShaderNodeTexImage'); e.image = bpy.data.images.load(f'{S}/tex/w_emi_col.png'); K.new(e.outputs[0], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 5
    mats[m] = M; return M
for i, p in enumerate(J['meta']):
    v, f, n, t, c = (D[k + str(i)] for k in 'vfntc'); me = bpy.data.meshes.new(p['name']); me.from_pydata(v.tolist(), [], f.tolist()); me.update(); li = np.empty(len(me.loops), 'i4'); me.loops.foreach_get('vertex_index', li); me.uv_layers.new(name='UVMap').data.foreach_set('uv', (t[li] * [1, -1] + [0, 1]).astype('f4').ravel()); a = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER'); a.data.foreach_set('color', np.c_[c[li], np.ones(len(li))].astype('f4').ravel()); me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool)); me.normals_split_custom_set_from_vertices(n.tolist()); o = bpy.data.objects.new(p['name'], me); me.materials.append(mat(p['mat'])); sc.collection.objects.link(o)
def light(name, loc, tgt, size, power, col): l = bpy.data.lights.new(name, 'AREA'); l.size = size; l.energy = power; l.color = col; o = bpy.data.objects.new(name, l); o.location = loc; o.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); sc.collection.objects.link(o)
light('key', (-2.2, -2.6, 3.0), (0, 0, 1.1), .9, 190, (1, .86, .68)); light('fill', (3., -2., 1.4), (0, 0, 1.1), 2.6, 45, (.70, .83, 1)); light('rim', (1.2, 3.0, 2.6), (0, 0, 1.2), 1., 170, (.85, .92, 1)); light('back', (-2.4, 2.4, 1.8), (0, 0, 1.), 1.4, 70, (1, .8, .6))
g = bpy.data.meshes.new('g'); z = J['lo']; g.from_pydata([(-9, -9, z), (9, -9, z), (9, 9, z), (-9, 9, z)], [], [(0, 1, 2, 3)]); go = bpy.data.objects.new('g', g); gm = bpy.data.materials.new('g'); gm.use_nodes = True; gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.11, .095, .08, 1); gm.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = .85; g.materials.append(gm); sc.collection.objects.link(go)
w = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.10, .115, .14, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .9; sc.world = w
V = np.concatenate([D[f'v{i}'] for i, p in enumerate(J['meta']) if not p['mat'].startswith('w_')]); mid = (V.min(0) + V.max(0)) / 2; H = float(np.ptp(V, axis=0).max()); head = D['v%d' % [p['name'] for p in J['meta']].index('eye_L')].mean(0) * .5 + D['v%d' % [p['name'] for p in J['meta']].index('eye_R')].mean(0) * .5
CAM = dict(front=((0, -1, .02), None, 1.0), q=((.62, -.8, .06), None, 1.0), back=((.25, 1, .1), None, 1.0), side=((1, -.05, .03), None, 1.), qb=((-.8, .65, .15), None, 1.), face=((.12, -1, .0), head, .34), faceq=((.72, -.72, .02), head, .34), eyes=((.1, -1, .02), head + [0, 0, .004], .13), torso=((.35, -1, .05), np.array([0, 0, 1.18]), .62), grip=((-.75, -.7, .15), np.array(J['grip'] or [0, 0, 1]), .42)); sc.render.engine = 'CYCLES'; cy = sc.cycles; cy.samples = J['spp']; cy.use_denoising = True; cy.max_bounces = 6; cy.transparent_max_bounces = 24; sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'; sc.view_settings.exposure = .35; sc.render.resolution_x, sc.render.resolution_y = J['size']
cd = bpy.data.cameras.new('c'); cd.lens = 70; cd.sensor_fit = 'VERTICAL'; cd.sensor_height = 24; co = bpy.data.objects.new('c', cd); sc.collection.objects.link(co); sc.camera = co
for k in J['cams']:
    d, t, s = CAM[k]; t = np.array(mid if t is None else t, 'f8'); s = H * 1.10 if s == 1.0 and k not in ('face',) else s; d = np.array(d, 'f8'); d /= np.linalg.norm(d); dist = s / 2 / (12 / 70); L = t + d * dist; co.location = L.tolist(); co.rotation_euler = (Vector(t.tolist()) - Vector(L.tolist())).to_track_quat('-Z', 'Y').to_euler(); sc.render.filepath = f"{J['out']}_{k}.png"; bpy.ops.render.render(write_still=True); print('wrote', sc.render.filepath, flush=True)
