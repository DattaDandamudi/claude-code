"""Banyan leaf-cluster atlas: real modelled leaves on twigs, shot orthographically in Cycles as albedo+alpha and normals.
4x4 tiles, twig base at the bottom centre of each tile. 0-5 drought clusters, 6-7 drought sprays, 8-13 lush clusters, 14-15 lush sprays.
bl.sh leaf_atlas.py -- outdir [res]"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, numpy as np
from geo import *
import bl
argv = sys.argv[sys.argv.index('--') + 1:]
OUT = argv[0]; RES = int(argv[1]) if len(argv) > 1 else 2048
os.makedirs(OUT, exist_ok=True)


def srgb(c):
    c = np.asarray(c, float) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


# ------------------------------------------------ leaf sheet: 6 kinds side by side, linear colour, plus height
KINDS = [  # body, body2, vein, spot
    ((56, 72, 38), (80, 98, 50), (142, 150, 96), (92, 86, 44)),       # 0 mature green
    ((76, 96, 46), (106, 124, 62), (164, 170, 108), (116, 110, 54)),   # 1 young green
    ((94, 92, 58), (120, 112, 72), (158, 146, 104), (92, 74, 48)),       # 2 drought olive
    ((142, 120, 70), (160, 138, 88), (182, 162, 114), (108, 80, 50)),   # 3 yellowing
    ((112, 86, 58), (136, 108, 76), (160, 132, 96), (78, 58, 42)),      # 4 dead brown
    ((112, 124, 74), (132, 142, 90), (166, 172, 120), (120, 112, 66)),  # 5 pale underside
]
W, H = 256, 384
sheet_c, sheet_h = [], []
for k, (a, b, v, sp) in enumerate(KINDS):
    x = np.linspace(-1, 1, W)[None].repeat(H, 0); y = np.linspace(0, 1, H)[:, None].repeat(W, 1)
    p = np.stack([x * 2 + k * 9, y * 3], -1)
    n = fbm(p * 1.6, 4); n2 = fbm(p * 7 + 5, 4)
    ax = np.abs(x)
    mid = np.exp(-(ax / (0.035 * (1.25 - y))) ** 2)
    ph = (y * 9.0 - ax * 2.6 - 0.5 * ax ** 2 + 0.06 * n)
    lat = np.exp(-((ph - np.round(ph)) / 0.055) ** 2) * (ax < 0.93)
    ph2 = (y * 40 + ax * 26 + n * 2); ph3 = (y * 34 - ax * 34 + n2)
    net = np.maximum(np.exp(-((ph2 - np.round(ph2)) / 0.14) ** 2), np.exp(-((ph3 - np.round(ph3)) / 0.14) ** 2))
    vein = np.clip(mid + 0.6 * lat + 0.12 * net, 0, 1)
    t = np.clip(0.5 + 0.9 * n + 0.25 * n2, 0, 1)[..., None]
    c = srgb(a) * (1 - t) + srgb(b) * t
    s = smoothstep(0.12, 0.4, n2 + 0.5 * n - (0.35 if k in (0, 1, 5) else 0.05))[..., None]
    c = c * (1 - 0.7 * s) + srgb(sp) * 0.7 * s
    edge = smoothstep(0.75, 1.0, ax + 0.2 * n2)[..., None] * (0.15 if k in (0, 1, 5) else 0.6)
    c = c * (1 - edge) + srgb(sp) * edge
    c = c * (1 - 0.75 * vein[..., None]) + srgb(v) * 0.75 * vein[..., None]
    sheet_c.append(c); sheet_h.append(np.clip(0.5 - 0.35 * vein + 0.15 * np.cos((ph - np.round(ph)) * TAU) * (1 - ax) + 0.05 * n2, 0, 1))
sheet_c = np.concatenate(sheet_c, 1); sheet_h = np.concatenate(sheet_h, 1)

bl.reset()


def img(name, a):
    h, w = a.shape[:2]
    im = bpy.data.images.new(name, w, h, float_buffer=True, is_data=True)
    px = np.ones((h, w, 4), np.float32)
    px[..., :3] = a if a.ndim == 3 else a[..., None]
    im.pixels.foreach_set(px.ravel())
    return im


IC, IH = img('leafc', sheet_c), img('leafh', sheet_h)

# ------------------------------------------------ geometry
NU, NV = 9, 13
su = np.linspace(-1, 1, NU); sv = np.linspace(0, 1, NV)


def leaf(base, d, up, L, kind, curl, fold, wave, g, dim=1.0):
    """Ovate blade with a short blunt tip, on a petiole."""
    d = norm(d); side = norm(np.cross(d, up)); nr = np.cross(side, d)
    w = 0.33 * L * g.uniform(0.9, 1.15)
    prof = np.sin(np.pi * np.clip(sv, 0, 1) ** 0.78) ** 0.72 * (1 - 0.22 * sv) + 0.02
    prof[0] = 0.10; prof[-1] = 0.015
    prof = prof * w / prof.max() * 1.0
    pet = L * g.uniform(0.14, 0.26)
    U = su[None].repeat(NV, 0); V = sv[:, None].repeat(NU, 1)
    a = curl * V                                    # bend along the blade
    al = np.where(np.abs(curl) < 1e-3, V, np.sin(a) / (curl if abs(curl) > 1e-3 else 1)); an = np.where(np.abs(curl) < 1e-3, 0, -(1 - np.cos(a)) / (curl if abs(curl) > 1e-3 else 1))
    x = U * prof[:, None]
    fz = np.abs(U) ** 1.4 * prof[:, None] * fold + wave * L * 0.03 * np.sin(V * 11 + g.uniform(0, 6)) * np.abs(U)
    x = x * np.sqrt(np.maximum(1 - fold * fold * 0.6, 0.2))
    b = base + d * pet
    P = b + side * x[..., None] + d * (al * L)[..., None] + nr * (an * L + fz)[..., None]
    uv = np.stack([(kind + 0.5 + U * 0.485) / len(KINDS), V * 0.98 + 0.01], -1)
    pt = tube(np.array([base, base + d * pet * 0.5 - nr * 0.004, b + d * L * 0.02]), [0.0035, 0.003, 0.003], 4, 'pet', cap=(False, False))
    pt.U[:] = [(kind + 0.5) / len(KINDS), 0.05]
    return sheet(P, uv, 'leaf'), pt


def cluster(g, lush, spray=False, sparse=False):
    parts, twigs = [], []
    Y0, Y1 = -0.5, 0.24
    n = 14
    main = np.stack([wander(n, 0.035, 5, g) * np.linspace(0, 1, n), np.linspace(Y0, Y1 + (0.12 if spray else 0), n), wander(n, 0.02, 4, g)], 1)
    paths = [(main, 0.0085)]
    for i in range(int(g.integers(11, 14)) if spray else int(g.integers(6, 9))):
        t = g.uniform(0.1, 0.95); j = int(t * (n - 1)); sgn = 1 if i % 2 else -1
        a = sgn * g.uniform(0.5, 1.15); L = g.uniform(0.28, 0.52) * (1.1 - 0.4 * t)
        d = np.array([np.sin(a), np.cos(a), g.uniform(-0.25, 0.45)])
        m = 8; q = main[j] + norm(d) * (np.linspace(0, L, m)[:, None]) + np.stack([wander(m, 0.012, 3, g), wander(m, 0.012, 3, g) + np.linspace(0, 1, m) ** 2 * 0.04, wander(m, 0.01, 3, g)], 1)
        q[0] = main[j]; paths.append((q, 0.0055))
    k = 0.5 if spray else 1.0
    for q, r in paths:
        t = tube(resample(q, step=0.03), r * k * np.linspace(1, 0.45, len(resample(q, step=0.03))), 6, 'twig', cap=(False, True)); twigs.append(t)
    for q, r in paths:
        L = arclen(q)[-1]
        dens = (17 if lush else 12.5) * (0.55 if sparse else 1) / k
        nl = max(1, int(L * dens * g.uniform(0.85, 1.15)))
        for i in range(nl):
            s = L * (1 - (i + g.uniform(0, 0.6)) / max(nl, 1) * (0.88 if lush else 0.7))
            c = np.array([np.interp(s, arclen(q), q[:, z]) for z in range(3)])
            tg = norm(q[-1] - q[0])
            sg = 1 if i % 2 else -1
            pr = np.array([tg[1], -tg[0], 0]) * sg
            f = np.exp(-(L - s) / 0.05)
            d = norm(tg * (0.35 + 1.1 * f + g.uniform(0, 0.5)) + pr * g.uniform(0.5, 1.1) * (1 - 0.6 * f) + np.array([0, 0, g.uniform(-0.15, 0.5)]) + (np.array([0, -g.uniform(0.2, 1.1), -0.1]) if not lush else np.array([0, -g.uniform(0, 0.35), 0])))
            up = norm(np.array([0, 0, 1.0]) + g.normal(0, 0.42 if lush else 0.6, 3))
            Ls = g.uniform(0.115, 0.185) * k * (1.0 if lush else 0.92)
            if lush:
                kd = g.choice([0, 0, 0, 1, 1, 5]) if f < 0.4 else g.choice([0, 1, 1, 1]); curl, fold = g.uniform(-0.1, 0.7), g.uniform(0.0, 0.35)
            else:
                kd = g.choice([2, 2, 2, 2, 3, 3, 4, 0]); curl, fold = g.uniform(0.2, 1.9), g.uniform(0.25, 0.95)
            parts += leaf(c, d, up, Ls, kd, curl, fold, 1.0 if not lush else 0.6, g)
        if not spray and g.random() < (0.9 if lush else 0.5):       # paired figs in the leaf axils
            for sgn in (-1, 1):
                s = L * g.uniform(0.55, 0.9); c = np.array([np.interp(s, arclen(q), q[:, z]) for z in range(3)])
                fg = blob(c + np.array([sgn * 0.014, 0, 0.012]), g.uniform(0.008, 0.0115) * (1 if lush else 0.8), 'fig' if lush else 'figdry', sub=2, amp=0.04); parts.append(fg)
    return parts + twigs


def wander(n, amp, corr, g):
    x = g.normal(size=n + 40); ke = np.exp(-np.arange(20) / corr)
    return amp * np.convolve(x, ke)[20:20 + n] / np.sqrt((ke * ke).sum())


mats = {}


def material(name, mode):
    m = bpy.data.materials.new(name + mode); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear(); N = nt.nodes.new; Lk = nt.links.new
    o = N('ShaderNodeOutputMaterial'); e = N('ShaderNodeEmission'); Lk(e.outputs[0], o.inputs[0])
    uv = N('ShaderNodeUVMap')
    if name in ('leaf', 'pet'):
        h = N('ShaderNodeTexImage'); h.image = IH; Lk(uv.outputs[0], h.inputs[0]); hs = h.outputs[0]
        c = N('ShaderNodeTexImage'); c.image = IC; Lk(uv.outputs[0], c.inputs[0]); cs = c.outputs[0]
    else:
        ns = N('ShaderNodeTexNoise'); ns.inputs['Scale'].default_value = 60; hs = ns.outputs[0]
        mx = N('ShaderNodeMix'); mx.data_type = 'RGBA'; Lk(ns.outputs[0], mx.inputs[0])
        A, B = dict(twig=((120, 108, 92), (78, 66, 52)), fig=((172, 58, 34), (140, 70, 40)), figdry=((92, 48, 34), (66, 42, 30)))[name]
        mx.inputs[6].default_value = (*srgb(A), 1); mx.inputs[7].default_value = (*srgb(B), 1); cs = mx.outputs[2]
    if mode == 'c':
        ao = N('ShaderNodeAmbientOcclusion'); ao.inputs['Distance'].default_value = 0.12; ao.samples = 4
        mr = N('ShaderNodeMapRange'); mr.inputs[3].default_value = 0.45; Lk(ao.outputs['AO'], mr.inputs[0])
        rnd = N('ShaderNodeNewGeometry')
        mr2 = N('ShaderNodeMapRange'); mr2.inputs[3].default_value = 0.72; mr2.inputs[4].default_value = 1.22; Lk(rnd.outputs['Random Per Island'], mr2.inputs[0])
        mu = N('ShaderNodeMath'); mu.operation = 'MULTIPLY'; Lk(mr.outputs[0], mu.inputs[0]); Lk(mr2.outputs[0], mu.inputs[1])
        Lk(cs, e.inputs[0]); Lk(mu.outputs[0], e.inputs[1])
    else:
        bp = N('ShaderNodeBump'); bp.inputs['Strength'].default_value = 0.35; bp.inputs['Distance'].default_value = 0.006; Lk(hs, bp.inputs['Height'])
        ge = N('ShaderNodeNewGeometry')
        dt = N('ShaderNodeVectorMath'); dt.operation = 'MULTIPLY_ADD'; Lk(bp.outputs[0], dt.inputs[0]); dt.inputs[1].default_value = (0.5, 0.5, 0.5); dt.inputs[2].default_value = (0.5, 0.5, 0.5)
        Lk(dt.outputs[0], e.inputs[0])
    return m


S = 1.0
objs = []
for t in range(16):
    g = rng(100 + t * 7)
    lush, spray = t >= 8, t in (6, 7, 14, 15)
    parts = cluster(g, lush, spray, sparse=t in (4, 5))
    cx, cy = (t % 4) - 1.5, 1.5 - (t // 4)
    for mt in ('leaf', 'pet', 'twig', 'fig', 'figdry'):
        ps = [p for p in parts if p.mat == mt]
        if not ps:
            continue
        q = merge_same(ps)
        P = q.P.copy()
        ext = max(np.abs(P[:, 0]).max() / 0.485, (P[:, 1].max()) / 0.485, 1.0)
        # keep inside the tile
        P[:, 0] = P[:, 0] / max(1.0, np.abs(np.vstack([z.P for z in parts])[:, 0]).max() / 0.48)
        ymax = np.vstack([z.P for z in parts])[:, 1].max()
        P[:, 1] = (P[:, 1] + 0.5) / max(1.0, (ymax + 0.5) / 0.975) - 0.495
        P[:, 1] = np.maximum(P[:, 1], -0.494)
        # author plane is XY facing +Z of Blender: kit->blender swaps, so pre-rotate
        K = np.stack([P[:, 0] + cx, P[:, 2], -(P[:, 1] + cy)], 1)
        o = bl.mesh_obj(f't{t}{mt}', K, q.T, q.U); objs.append((o, mt))
sc = bpy.context.scene
cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = 4; co = bpy.data.objects.new('c', cam); co.location = (0, 0, 5); sc.collection.objects.link(co); sc.camera = co
sc.render.engine = 'CYCLES'; sc.cycles.samples = 24; sc.cycles.use_denoising = False; sc.cycles.max_bounces = 1; sc.render.film_transparent = True
sc.render.resolution_x = sc.render.resolution_y = RES; sc.render.resolution_percentage = 100
sc.view_settings.view_transform = 'Raw'; sc.render.image_settings.file_format = 'OPEN_EXR'; sc.render.image_settings.color_depth = '16'; sc.render.image_settings.color_mode = 'RGBA'
sc.cycles.pixel_filter_type = 'BLACKMAN_HARRIS'; sc.cycles.filter_width = 1.2
res = {}
for mode in ('c', 'n'):
    M = {}
    for o, mt in objs:
        if mt not in M:
            M[mt] = material(mt, mode)
        o.data.materials.clear(); o.data.materials.append(M[mt])
    sc.render.filepath = os.path.join(OUT, f'atlas_{mode}.exr')
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(sc.render.filepath); im.colorspace_settings.name = 'Non-Color'
    a = np.empty(RES * RES * 4, np.float32); im.pixels.foreach_get(a); res[mode] = a.reshape(RES, RES, 4)[::-1].copy()
np.savez_compressed(os.path.join(OUT, 'atlas_raw.npz'), c=res['c'].astype(np.float16), n=res['n'].astype(np.float16))
print('atlas rendered', RES)
