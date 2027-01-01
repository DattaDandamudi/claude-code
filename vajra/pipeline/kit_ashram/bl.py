"""Blender-side helpers: mesh exchange, collapse decimation, Cycles AO bake to vertices, preview renders. Kit space is Y up, Blender is Z up."""
import bpy
import numpy as np
from mathutils import kdtree


def to_bl(P):
    return np.stack([P[:, 0], -P[:, 2], P[:, 1]], 1)


def from_bl(P):
    return np.stack([P[:, 0], P[:, 2], -P[:, 1]], 1)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def mesh_obj(name, P, T, U=None, link=True):
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(P))
    me.vertices.foreach_set('co', to_bl(np.asarray(P)).astype(np.float32).ravel())
    me.loops.add(len(T) * 3)
    me.loops.foreach_set('vertex_index', np.asarray(T).astype(np.int32).ravel())
    me.polygons.add(len(T))
    me.polygons.foreach_set('loop_start', np.arange(len(T), dtype=np.int32) * 3)
    me.polygons.foreach_set('loop_total', np.full(len(T), 3, np.int32))
    me.polygons.foreach_set('use_smooth', np.ones(len(T), bool))
    if U is not None:
        l = me.uv_layers.new(name='UV0')
        l.data.foreach_set('uv', np.asarray(U)[np.asarray(T).ravel()].astype(np.float32).ravel())
    me.update(calc_edges=True)
    o = bpy.data.objects.new(name, me)
    if link:
        bpy.context.scene.collection.objects.link(o)
    return o


def read(o):
    dg = bpy.context.evaluated_depsgraph_get()
    e = o.evaluated_get(dg)
    me = e.to_mesh()
    me.calc_loop_triangles()
    P = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', P)
    T = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('vertices', T)
    e.to_mesh_clear()
    return from_bl(P.reshape(-1, 3).astype(float)), T.reshape(-1, 3).astype(np.int64)


def decimate(P, T, target, smooth=0):
    o = mesh_obj('dec', P, T)
    if smooth:
        m = o.modifiers.new('s', 'SMOOTH'); m.iterations = smooth; m.factor = 0.35
    m = o.modifiers.new('d', 'DECIMATE')
    m.ratio = min(1.0, target / len(T)); m.use_collapse_triangulate = True
    r = read(o)
    bpy.data.objects.remove(o)
    return r


def vnormals(P, T):
    fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    N = np.zeros_like(P)
    for k in range(3):
        for c in range(3):
            N[:, k] += np.bincount(T[:, c], fn[:, k], len(P))
    return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)


def nearest(src, dst):
    kd = kdtree.KDTree(len(src))
    for i, p in enumerate(src):
        kd.insert(p, i)
    kd.balance()
    return np.array([kd.find(p)[1] for p in dst])


def smooth_scalar(x, T, it=1):
    e = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]])
    n = len(x)
    for _ in range(it):
        s = np.bincount(e[:, 0], x[e[:, 1]], n) + np.bincount(e[:, 1], x[e[:, 0]], n)
        c = np.bincount(e[:, 0], minlength=n) + np.bincount(e[:, 1], minlength=n)
        x = 0.5 * x + 0.5 * s / np.maximum(c, 1)
    return x


def bake_ao(P, T, dist=1.2, samples=48, ground=True, occluders=(), gy=0.0):
    """Ambient occlusion at vertices, 0..1. P,T one merged mesh."""
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = False
    if sc.world is None:
        sc.world = bpy.data.worlds.new('w')
    sc.world.light_settings.distance = dist
    o = mesh_obj('ao', P, T)
    mt = bpy.data.materials.new('aomat')
    o.data.materials.append(mt)
    ca = o.data.color_attributes.new('ao', 'FLOAT_COLOR', 'POINT')
    o.data.color_attributes.active_color = ca
    ex = []
    if ground:
        r = np.abs(P).max() * 3 + 5
        ex.append(mesh_obj('g', np.array([[-r, gy, -r], [r, gy, -r], [r, gy, r], [-r, gy, r]]), np.array([[0, 2, 1], [0, 3, 2]])))
    for (p, t) in occluders:
        ex.append(mesh_obj('oc', p, t))
    for x in bpy.context.selected_objects:
        x.select_set(False)
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    sc.render.bake.target = 'VERTEX_COLORS'
    bpy.ops.object.bake(type='AO')
    c = np.empty(len(P) * 4, np.float32)
    o.data.color_attributes['ao'].data.foreach_get('color', c)
    ao = c.reshape(-1, 4)[:, 0].astype(float)
    for x in ex + [o]:
        me = x.data
        bpy.data.objects.remove(x)
        bpy.data.meshes.remove(me)
    bpy.data.materials.remove(mt)
    return np.clip(ao, 0, 1)
