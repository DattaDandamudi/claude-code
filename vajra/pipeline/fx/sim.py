# Smoke and fire simulations for the flipbooks, baked with Mantaflow and written as npz (float16 grids per frame).
#   tools/bl.sh pipeline/fx/sim.py -- <scene> <out dir> [--res 88] [--noise 2]
# scenes: puff billow wisp flame fireball.   pipeline/fx/books.py turns the npz files into the texture sheets.
import bpy, sys, os, math, shutil, random, time
import numpy as np
A = sys.argv[sys.argv.index('--') + 1:]
scene, out = A[0], os.path.abspath(A[1])
opt = {A[i][2:]: A[i + 1] for i in range(2, len(A), 2)}
RES, NOISE = int(opt.get('res', 88)), int(opt.get('noise', 2))
cache = os.path.join(out, 'cache_' + scene); shutil.rmtree(cache, ignore_errors=True); os.makedirs(cache)
random.seed(7)
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene

# first, last: frames that are kept.  Domain is 2 x 2 x size z metres, its floor at z = 0.
CFG = {
    'puff':     dict(first=2, last=65, z=2.0, vort=0.5, beta=0.05, alpha=0.0, dissolve=34, ts=0.85),
    'billow':   dict(first=3, last=66, z=2.0, vort=0.22, beta=0.55, alpha=0.0, dissolve=60, ts=0.62),
    'wisp':     dict(first=3, last=66, z=2.0, vort=0.55, beta=0.10, alpha=0.0, dissolve=40, ts=0.8),
    'flame':    dict(first=34, last=113, z=2.0, vort=0.30, beta=1.6, alpha=0.0, dissolve=22, ts=0.85),
    'fireball': dict(first=2, last=65, z=2.0, vort=0.55, beta=0.8, alpha=0.0, dissolve=44, ts=0.5),
}[scene]

bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, CFG['z'] / 2)); dom = bpy.context.object; dom.scale = (2, 2, CFG['z'])
bpy.ops.object.transform_apply(scale=True)
m = dom.modifiers.new('fluid', 'FLUID'); m.fluid_type = 'DOMAIN'; d = m.domain_settings
d.domain_type = 'GAS'; d.resolution_max = RES; d.cache_directory = cache; d.cache_type = 'ALL'; d.cache_data_format = 'OPENVDB'; d.cache_noise_format = 'OPENVDB'
d.use_adaptive_domain = False; d.vorticity = CFG['vort']; d.alpha = CFG['alpha']; d.beta = CFG['beta']; d.time_scale = CFG['ts']
d.use_dissolve_smoke = True; d.dissolve_speed = CFG['dissolve']; d.use_dissolve_smoke_log = True
d.use_noise = NOISE > 1
if NOISE > 1: d.noise_scale = NOISE; d.noise_strength = 0.9; d.noise_pos_scale = 2.2
for side in ('front', 'back', 'left', 'right', 'top', 'bottom'): setattr(d, 'use_collision_border_' + side, False)
d.cache_frame_start = 1; d.cache_frame_end = CFG['last']; S.frame_start = 1; S.frame_end = CFG['last']; S.render.fps = 30
d.burning_rate = 0.62; d.flame_smoke = 0.35; d.flame_vorticity = 0.45; d.flame_ignition = 1.5; d.flame_max_temp = 3.0


def emitter(loc, r, on, kind='SMOKE', dens=1.0, temp=1.0, fuel=1.0, vn=0.0, v=(0, 0, 0), vr=0.0, squash=1.0, lumpy=0.25):
    """A lumpy blob that feeds the sim during the frames on=(a, b)."""
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=r, location=loc); o = bpy.context.object
    ph = [random.random() * 6.28 for _ in range(6)]
    for p in o.data.vertices:
        c = p.co / r; k = 1 + lumpy * (math.sin(c.x * 5 + ph[0]) * math.sin(c.y * 4.3 + ph[1]) + 0.6 * math.sin(c.z * 7 + ph[2]) * math.sin(c.x * 8 + ph[3]))
        p.co = p.co * k; p.co.z *= squash
    q = o.modifiers.new('fluid', 'FLUID'); q.fluid_type = 'FLOW'; f = q.flow_settings; f.flow_type = kind; f.flow_behavior = 'INFLOW'
    f.density = dens; f.temperature = temp; f.fuel_amount = fuel; f.subframes = 2; f.surface_distance = 0.5; f.volume_density = 1.0
    if vn or any(v) or vr: f.use_initial_velocity = True; f.velocity_normal = vn; f.velocity_coord = v; f.velocity_random = vr; f.velocity_factor = 0
    for fr, val in ((1, on[0] <= 1), (on[0], True), (on[1], True), (on[1] + 1, False)): f.use_inflow = val; f.keyframe_insert('use_inflow', frame=fr)
    return o


if scene == 'puff':       # a fist of dust thrown out in uneven jets: every jet rolls up its own ring
    for i in range(9):
        a = i * 2.399; z = math.sin(i * 2.1); k = 1.5 + 1.1 * ((i * 7) % 5) / 4; r = 0.16 + 0.02 * (i % 3)
        emitter((math.cos(a) * r, math.sin(a) * r, 1.0 + 0.13 * z), 0.07 + 0.02 * (i % 3), (1, 4), dens=1.0, temp=0.5, vn=0.4, v=(math.cos(a) * k, math.sin(a) * k, 1.1 * z * k * 0.6), vr=0.9, lumpy=0.4)
elif scene == 'billow':   # hot smoke let go in one breath: it rolls up and thins out
    for i in range(5):
        a = i * 2.399; emitter((math.cos(a) * 0.16, math.sin(a) * 0.16, 0.42 + 0.05 * (i % 2)), 0.20, (1, 9), dens=1.0, temp=1.3, vn=0.3, v=(math.cos(a) * 0.5, math.sin(a) * 0.5, 0.9), vr=0.7)
elif scene == 'wisp':     # thin sheets sheared against each other
    for i in range(9):
        a = i * 2.399 + 0.4; r = 0.16 + 0.055 * i; o = emitter((math.cos(a) * r, math.sin(a) * r, 0.55 + 0.1 * (i % 5)), 0.12, (1, 3), dens=0.9, temp=0.5, v=(-math.sin(a) * 3.2, math.cos(a) * 3.2, 1.2 * (1 if i % 2 else -0.3)), vr=1.5, squash=0.35)
        o.rotation_euler = (random.random() * 1.2, random.random() * 1.2, a)
elif scene == 'flame':    # a small wood fire; several tongues
    for i in range(6):
        a = i * 2.399; r = 0.05 + 0.055 * i; emitter((math.cos(a) * r, math.sin(a) * r, 0.16), 0.13, (1, 200), kind='FIRE', dens=0.3, temp=1.2, fuel=1.15 - 0.09 * i, v=(0, 0, 0.9), vr=0.9, squash=0.5)
elif scene == 'fireball':
    for i in range(6):
        a = i * 2.399; rr = 0.05 + 0.045 * (i % 3); emitter((math.cos(a) * rr, math.sin(a) * rr, 0.66 + 0.09 * math.sin(i * 1.7)), 0.11, (1, 3), kind='BOTH', dens=0.7, temp=1.3, fuel=0.55, vn=1.2, v=(math.cos(a) * 1.5, math.sin(a) * 1.5, 0.5 + 0.9 * math.sin(i * 2.3)), vr=1.2, lumpy=0.45)

bpy.context.view_layer.objects.active = dom; bpy.ops.object.select_all(action='DESELECT'); dom.select_set(True)
t0 = time.time(); print('bake', scene, RES, flush=True); print(bpy.ops.fluid.bake_all(), '%.0f s' % (time.time() - t0), flush=True)

import openvdb
def grids(path):
    return {g.name: g for g in openvdb.readAllGridMetadata(path)} if os.path.exists(path) else {}
def dense(path, name, shape, comps=0):
    g = openvdb.read(path, name); a = np.zeros(tuple(shape) + ((3,) if comps else ()), np.float32); g.copyToArray(a, ijk=(0, 0, 0)); return a
n0 = CFG['first']; first = True; store = {}
base = RES; frames = range(CFG['first'], CFG['last'] + 1)
for k, fr in enumerate(frames):
    pd = os.path.join(cache, 'data', 'fluid_data_%04d.vdb' % fr); pn = os.path.join(cache, 'noise', 'fluid_noise_%04d.vdb' % fr)
    gd, gn = grids(pd), grids(pn)
    if first:
        print('data', sorted(gd), 'noise', sorted(gn), flush=True); first = False
        nz = int(round(RES * CFG['z'] / max(2, CFG['z']))); nx = int(round(RES * 2 / max(2, CFG['z'])))
    shp = (nx, nx, nz); N = NOISE if gn else 1; hs = tuple(s * N for s in shp); src = pn if gn else pd
    dn = 'density_noise' if 'density_noise' in gn else 'density'; fn = 'flame_noise' if 'flame_noise' in gn else 'flame'
    rec = {'density': dense(src if dn in (gn or gd) else pd, dn, hs if dn in gn else shp)}
    if fn in gn: rec['flame'] = dense(pn, fn, hs)
    elif 'flame' in gd: rec['flame'] = dense(pd, 'flame', shp)
    for c in ('temperature', 'heat'):
        if c in gd: rec['temperature'] = dense(pd, c, shp); break
    if 'velocity' in gd: rec['velocity'] = dense(pd, 'velocity', shp, 3)
    for key, v in rec.items(): store.setdefault(key, []).append(v.astype(np.float16))
np.savez(os.path.join(out, scene + '.npz'), **{k: np.stack(v) for k, v in store.items()})
print('wrote', scene, {k: (len(v),) + v[0].shape for k, v in store.items()}, '%.0f s' % (time.time() - t0), flush=True)
shutil.rmtree(cache, ignore_errors=True)
