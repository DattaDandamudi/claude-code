"""Mesh toolkit for kit_baori. Everything is authored in game space (x right, y up, +z front, metres) and turned to
Blender space only when a mesh is created. Faces are quads (index -1 in slot 3 = triangle) with per-corner UV and data."""
import bpy, math, os, sys
import numpy as np
from mathutils import Matrix, Vector

RED, BLOCKS, TRIM, GNEISS, SCHIST, TRIMG, BRONZE, SCREE = ('M_sandstone_red', 'M_sandstone_blocks', 'M_trim_red', 'M_gneiss_cliff',
    'M_schist_carved', 'M_trim_granite', 'M_bronze_aged', 'M_rock_scree')
SCRATCH = os.environ.get('KIT_SCRATCH', '/tmp/claude-0/s/735038816255/scratchpad/kit-baori')

# ---------- noise ----------
def _h(i, j, k, s):
    n = (i.astype(np.int64) * 374761393 + j.astype(np.int64) * 668265263 + k.astype(np.int64) * 2147483647 + s * 1274126177) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    n = ((n ^ (n >> 16)) * 2246822519) & 0xFFFFFFFF
    return ((n ^ (n >> 15)) & 0xFFFFFF) / 0xFFFFFF
def noise(p, seed=0):
    """value noise -1..1, p (...,3)"""
    p = np.asarray(p, float); f = np.floor(p); t = p - f; t = t * t * t * (t * (t * 6 - 15) + 10); i, j, k = f[..., 0], f[..., 1], f[..., 2]
    x, y, z = t[..., 0], t[..., 1], t[..., 2]; r = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                r = r + _h(i + a, j + b, k + c, seed) * (x if a else 1 - x) * (y if b else 1 - y) * (z if c else 1 - z)
    return r * 2 - 1
def fbm(p, seed=0, oct=4, gain=.5, lac=2.03):
    p = np.asarray(p, float); a, s, n = 1., 0., 0.
    for o in range(oct): s = s + a * noise(p, seed + o * 17); n += a; a *= gain; p = p * lac + 3.17
    return s / n
def sstep(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

# ---------- trim sheet ----------
def trow(row, t):  # t 0 = top of the row, 1 = bottom
    return 1 - (row + t) / 8
def tband(k, t):  # the four 0.125 m bands inside row 4: 0 beads, 1 diamonds, 2 rope, 3 small petals
    return 1 - (4 + (k + t) / 4) / 8

class Geo:
    def __init__(s): s.v, s.f, s.uv, s.m, s.w, s.c, s.n = [], [], [], [], [], [], 0; s.empties = []
    def add(s, v, f, mat, uv=None, wear=0., cav=0.):
        v = np.asarray(v, float).reshape(-1, 3); f = np.asarray(f, int).reshape(-1, 4); m = len(f)
        if not m: return s
        s.v.append(v); s.f.append(np.where(f >= 0, f + s.n, -1)); s.n += len(v)
        s.uv.append(np.full((m, 4, 2), np.nan) if uv is None else np.asarray(uv, float).reshape(m, 4, 2))
        s.m.append(np.full(m, mat, dtype=object) if isinstance(mat, str) else np.asarray(mat, dtype=object))
        for dst, a in ((s.w, wear), (s.c, cav)):
            a = np.asarray(a, float); a = np.broadcast_to(a[:, None] if a.ndim == 1 else a, (m, 4)); dst.append(a.copy())
        return s
    def arrays(s):
        return (np.concatenate(s.v), np.concatenate(s.f), np.concatenate(s.uv), np.concatenate(s.m), np.concatenate(s.w), np.concatenate(s.c))
    def merge(s, o, pos=(0, 0, 0), ry=0., scale=1., mirror=False, empties=True):
        if not o.v: return s
        v, f, uv, m, w, c = o.arrays(); v = xf(v, pos, ry, scale, mirror)
        if mirror: q = f[:, 3] >= 0; g = f.copy(); g[q] = f[q][:, [3, 2, 1, 0]]; g[~q] = np.stack([f[~q][:, 2], f[~q][:, 1], f[~q][:, 0], f[~q][:, 3]], 1); \
            uv2, w2, c2 = uv.copy(), w.copy(), c.copy(); \
            uv2[q] = uv[q][:, [3, 2, 1, 0]]; uv2[~q] = uv[~q][:, [2, 1, 0, 3]]; w2[q] = w[q][:, [3, 2, 1, 0]]; w2[~q] = w[~q][:, [2, 1, 0, 3]]; c2[q] = c[q][:, [3, 2, 1, 0]]; c2[~q] = c[~q][:, [2, 1, 0, 3]]; f, uv, w, c = g, uv2, w2, c2
        s.v.append(v); s.f.append(np.where(f >= 0, f + s.n, -1)); s.n += len(v); s.uv.append(uv); s.m.append(m); s.w.append(w); s.c.append(c)
        if empties: s.empties += [(k, tuple(xf(np.array([p]), pos, ry, scale, mirror)[0])) for k, p in o.empties]
        return s
    def empty(s, kind, p): s.empties.append((kind, tuple(p))); return s
    def tris(s):
        f = np.concatenate(s.f); return int((f[:, 3] >= 0).sum() * 2 + (f[:, 3] < 0).sum())
    def deform(s, fn):  # fn(v)->v, position based so shared edges stay closed
        s.v = [fn(v) for v in s.v]; return s

def xf(v, pos=(0, 0, 0), ry=0., scale=1., mirror=False):
    v = v * scale
    if mirror: v = v * np.array([-1, 1, 1])
    c, n = math.cos(ry), math.sin(ry); return np.stack([v[:, 0] * c + v[:, 2] * n, v[:, 1], -v[:, 0] * n + v[:, 2] * c], 1) + np.asarray(pos, float)

def face_normals(v, f):
    a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]; d = np.where(f[:, 3:4] >= 0, v[f[:, 3]], a); n = np.cross(c - a, d - b); t = f[:, 3] < 0
    n[t] = np.cross(b[t] - a[t], c[t] - a[t]); return n

def grid(g, P, mat, hint=None, uv=None, wear=0., cav=0., close_i=False, close_j=False, center=None):
    """P (a,b,3) vertex lattice. hint: outward direction, or center: a point/axis the surface faces away from. mat/wear/cav: scalar, or per j-segment list, or per-vertex (a,b)."""
    P = np.asarray(P, float); a, b = P.shape[:2]; I = np.arange(a * b).reshape(a, b)
    ia = np.arange(a if close_i else a - 1); jb = np.arange(b if close_j else b - 1); i, j = np.meshgrid(ia, jb, indexing='ij'); i2, j2 = (i + 1) % a, (j + 1) % b
    q = np.stack([I[i, j], I[i2, j], I[i2, j2], I[i, j2]], -1).reshape(-1, 4); jj = j.reshape(-1); V = P.reshape(-1, 3)
    def corner(A): A = np.asarray(A, float); return np.stack([A[i, j], A[i2, j], A[i2, j2], A[i, j2]], -1).reshape(-1, 4) if A.ndim == 2 else A
    def seg(A):
        if isinstance(A, (list, tuple)): return np.asarray(A, float)[jj]
        A = np.asarray(A, float); return corner(A) if A.ndim == 2 else (A[jj] if A.ndim == 1 else A)
    U = None
    if uv is not None: uv = np.asarray(uv, float); U = np.stack([corner(uv[..., 0]), corner(uv[..., 1])], -1)
    M = np.asarray(mat, dtype=object)[jj] if isinstance(mat, (list, tuple)) else mat
    W, C = seg(wear), seg(cav); n = face_normals(V, q); flip = False
    if hint is not None: flip = (n * np.asarray(hint, float)).sum() < 0
    elif center is not None: flip = (n * (V[q].mean(1) - np.asarray(center, float))).sum() < 0
    if flip:
        q = q[:, ::-1]; U = None if U is None else U[:, ::-1]
        if np.ndim(W) == 2: W = W[:, ::-1]
        if np.ndim(C) == 2: C = C[:, ::-1]
    # drop collapsed quads to triangles
    return g.add(V, q, M, U, W, C)

def poly(g, pts, mat, hint, uv=None, wear=0., cav=0.):
    """fan-triangulated convex-ish polygon"""
    pts = np.asarray(pts, float); n = len(pts); f = [[0, k, k + 1, -1] for k in range(1, n - 1)]
    if n == 4: f = [[0, 1, 2, 3]]
    f = np.array(f); nn = face_normals(pts, f).sum(0)
    if nn @ np.asarray(hint, float) < 0: f = np.array([[r[3], r[2], r[1], r[0]] if r[3] >= 0 else [r[2], r[1], r[0], -1] for r in f])
    U = None
    if uv is not None: uv = np.asarray(uv, float); U = uv[np.maximum(f, 0)]
    return g.add(pts, f, mat, U, wear, cav)

def cbox(g, c, s, ch=.02, mat=RED, faces='xXyYzZ', wear=1., uv=None, taper=(1, 1)):
    """chamfered box, centre c, size s. faces: which big faces exist (lower case = negative side)."""
    c = np.asarray(c, float); h = np.asarray(s, float) / 2; ch = min(ch, *(h * .9)); L = []
    F = {'x': (0, -1), 'X': (0, 1), 'y': (1, -1), 'Y': (1, 1), 'z': (2, -1), 'Z': (2, 1)}
    def P(sx, sy, sz, ax):  # corner point on the face whose axis is ax
        p = np.array([sx, sy, sz]) * h; 
        for k in range(3):
            if k != ax: p[k] -= [sx, sy, sz][k] * ch
        if sy > 0: p[0] *= taper[0]; p[2] *= taper[1]
        return p + c
    for k in faces:
        ax, sg = F[k]; o = [i for i in range(3) if i != ax]; pts = []
        for (u, v) in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            q = [0, 0, 0]; q[ax] = sg; q[o[0]] = u; q[o[1]] = v; pts.append(P(*q, ax))
        n = [0, 0, 0]; n[ax] = sg; poly(g, pts, mat, n)
    if ch > 0:
        for ax in range(3):
            o = [i for i in range(3) if i != ax]
            for u in (-1, 1):
                for v in (-1, 1):
                    names = 'xyz'; fa = names[o[0]] if u < 0 else names[o[0]].upper(); fb = names[o[1]] if v < 0 else names[o[1]].upper()
                    if fa not in faces or fb not in faces: continue
                    pts = []
                    for t, axis in ((-1, o[0]), (1, o[0]), (1, o[1]), (-1, o[1])):
                        q = [0, 0, 0]; q[ax] = t; q[o[0]] = u; q[o[1]] = v; pts.append(P(*q, axis))
                    n = [0, 0, 0]; n[o[0]] = u; n[o[1]] = v; poly(g, pts, mat, n, wear=wear)
        for sx in (-1, 1):
            for sy in (-1, 1):
                for sz in (-1, 1):
                    if all((('xyz'[k] if sg < 0 else 'XYZ'[k]) in faces) for k, sg in enumerate((sx, sy, sz))): poly(g, [P(sx, sy, sz, a) for a in range(3)], mat, (sx, sy, sz), wear=wear)
    return g

def lathe(g, prof, n, mat, center=(0, 0, 0), phase=0., uv=None, wear=0., cav=0., cap=False, sq=None, arc=None):
    """prof [(r,y)...]; mat may be per segment. uv: 'm' metres wrap, or per-point v list with u repeat count: (vlist, urep)."""
    prof = np.asarray(prof, float); m = len(prof); full = arc is None; a0, a1 = (0, 2 * math.pi) if full else arc
    th = np.linspace(a0, a1, n + 1) + phase; R = prof[None, :, 0] * np.ones((n + 1, 1))
    P = np.stack([np.sin(th)[:, None] * R + center[0], np.broadcast_to(prof[:, 1] + center[1], (n + 1, m)), np.cos(th)[:, None] * R + center[2]], -1)
    s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(prof, axis=0).T))]); rmax = prof[:, 0].max(); turn = (th - th[0]) / (2 * math.pi)
    circ = 2 * math.pi * rmax * (a1 - a0) / (2 * math.pi)
    if isinstance(uv, tuple): vv, rep = uv; U = np.stack([np.repeat(turn[:, None] * rep, m, 1), np.broadcast_to(np.asarray(vv, float), (n + 1, m))], -1)
    else: k = max(1, round(circ)) if full else circ; U = np.stack([np.repeat((th - th[0])[:, None] / (a1 - a0) * k, m, 1), np.broadcast_to(s, (n + 1, m))], -1)
    ctr = np.array([center[0], 0, center[2]])
    # orientation from the profile: outward = right-hand side of travel when y increases
    k = Geo(); grid(k, P, mat, None, U, wear, cav); v, f, uv_, m_, w_, c_ = k.arrays(); fn = face_normals(v, f); mid = v[f].mean(1); t = np.arange(len(f)) % (m - 1)
    dr, dy = np.diff(prof[:, 0])[t], np.diff(prof[:, 1])[t]; ang = np.arctan2(mid[:, 0] - center[0], mid[:, 2] - center[2]); want = np.stack([np.sin(ang) * dy, -dr, np.cos(ang) * dy], 1)
    if (fn * want).sum() < 0: f, uv_, w_, c_ = f[:, ::-1], uv_[:, ::-1], w_[:, ::-1], c_[:, ::-1]
    keep = np.linalg.norm(fn, axis=1) > 1e-10; g.add(v, f[keep], m_[keep], uv_[keep], w_[keep], c_[keep])
    return g

def sweep(g, prof, x0, x1, nx, mats, row=None, wear=None, cav=None, scale=1., mitre0=0., mitre1=0., cap0=False, cap1=False, jitter=None):
    """extrude profile [(z,y)...] along x. mats per segment. row per segment: None (metres) or (vtop,vbottom) handled by row=[(v_a,v_b),...] giving v at both ends of the
    segment; u runs x/(4*scale). mitre0/1: x start/end shifts by mitre*z."""
    prof = np.asarray(prof, float); m = len(prof); xs = np.linspace(x0, x1, nx + 1)
    for j in range(m - 1):
        za, ya = prof[j]; zb, yb = prof[j + 1]; t = np.linspace(0, 1, nx + 1)
        Xa = (x0 + mitre0 * za) * (1 - t) + (x1 + mitre1 * za) * t; Xb = (x0 + mitre0 * zb) * (1 - t) + (x1 + mitre1 * zb) * t
        P = np.stack([np.stack([Xa, np.full(nx + 1, ya), np.full(nx + 1, za)], -1), np.stack([Xb, np.full(nx + 1, yb), np.full(nx + 1, zb)], -1)], 1)
        r = row[j] if row else None; U = None; sc = scale[j] if isinstance(scale, (list, tuple)) else scale
        if r is not None: U = np.stack([P[..., 0] / (4 * sc), np.broadcast_to(np.array(r), (nx + 1, 2))], -1)
        dz, dy = zb - za, yb - ya; hint = (0, -dz, dy)
        grid(g, P, mats[j] if isinstance(mats, (list, tuple)) else mats, hint, U, wear[j] if wear else 0., cav[j] if cav else 0.)
    for on, x, mi, sg in ((cap0, x0, mitre0, -1), (cap1, x1, mitre1, 1)):
        if on: poly(g, [(x + mi * z, y, z) for z, y in prof], mats if isinstance(mats, str) else (on if isinstance(on, str) else RED), (sg, 0, 0))
    return g

def cusp_arch(w, h, spring, n=5, d=.1, seg=4, ogee=.06):
    """points of a cusped (multifoil) arch opening from the left foot to the right foot: width w, apex height h, springing height."""
    a = w / 2; b = h - spring; N = n * seg; t = np.linspace(math.pi, 0, N + 1); s = np.abs(np.sin(n * t)) ** .7; r = 1 - d + d * s
    x = a * np.cos(t) * r; y = spring + b * np.sin(t) * r * (1 - ogee) ; k = np.exp(-((t - math.pi / 2) / .16) ** 2); y = y + (h - y.max()) * k if n % 2 else y + b * ogee * k
    y = np.minimum(y, h); x[0], x[-1] = -a, a; y[0] = y[-1] = spring
    return np.concatenate([[[-a, 0]], np.stack([x, y], 1), [[a, 0]]])

def arch_wall(g, x0, x1, y0, y1, zf, zb, arch, cx, cy, mat, mat_soffit=None, back=True, wear_edge=True, border=None):
    """slab x0..x1, y0..y1 between zf (front) and zb (back) pierced by an arch opening (points relative to cx,cy at the foot)."""
    A = arch + np.array([cx, cy]); n = len(A); c = np.array([cx, cy]); O = []
    for i, (x, y) in enumerate(A):  # project each arch point outward to the rectangle
        if i == 0: O.append((x0, cy)); continue
        if i == n - 1: O.append((x1, cy)); continue
        dx, dy = x - cx, max(y - cy - (A[1][1] - cy) * .5, 1e-4); k = min((x1 - cx) / dx if dx > 1e-6 else ((x0 - cx) / dx if dx < -1e-6 else 1e9), (y1 - (cy + (A[1][1] - cy) * .5)) / dy)
        O.append((cx + dx * k, cy + (A[1][1] - cy) * .5 + dy * k))
    O = np.array(O)
    # make sure the two upper rectangle corners are hit exactly
    for X in (x0, x1):
        i = int(np.argmin(np.hypot(O[1:-1, 0] - X, O[1:-1, 1] - y1))) + 1; O[i] = (X, y1)
    ch = .018 if wear_edge else 0
    ctr = np.array([cx, cy + (y1 - cy) * .4]); B = A + (A - ctr) / np.maximum(np.linalg.norm(A - ctr, axis=1, keepdims=True), 1e-6) * ch if ch else A
    def ring(Q, z): return np.concatenate([Q, np.full((len(Q), 1), z)], 1)
    for z, sg in ((zf, 1),) + (((zb, -1),) if back else ()):
        grid(g, np.stack([ring(O, z), ring(B, z)], 1), mat, (0, 0, sg))
        if ch: 
            P = np.stack([ring(B, z), ring(A, z - sg * ch)], 1); grid(g, P, mat, (0, 0, sg), wear=1.)
    zs = [zf - ch, zb + (ch if back else 0)]; P = np.stack([ring(A, z) for z in zs], 1); k = Geo(); grid(k, P, mat_soffit or mat); v, f, uv, m, w, cc = k.arrays()
    s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(A, axis=0).T))]); U = np.stack([np.stack([s[f[:, i] // 2] for i in range(4)], 1), v[f][:, :, 2]], -1)
    fn = face_normals(v, f); mid = v[f].mean(1); want = np.concatenate([ctr[None] - mid[:, :2], np.zeros((len(f), 1))], 1); fl = (fn * want).sum(1) < 0
    f = np.where(fl[:, None], f[:, ::-1], f); U = np.where(fl[:, None, None], U[:, ::-1], U); g.add(v, f, m, U)
    if y0 < cy: poly(g, [(x0, y0, zf), (x1, y0, zf), (x1, cy, zf), (x0, cy, zf)], mat, (0, 0, 1)); back and poly(g, [(x0, y0, zb), (x1, y0, zb), (x1, cy, zb), (x0, cy, zb)], mat, (0, 0, -1))
    return g

# ---------- Blender side ----------
def preview_mat(name):
    m = bpy.data.materials.get(name)
    if not m: m = bpy.data.materials.new(name); m.use_nodes = True
    return m

def make_mesh(name, g, weld=1e-4, sharp=38, wn=True, normals=True):
    v, f, uv, mats, w, c = g.arrays()
    key = np.round(v / weld).astype(np.int64); _, idx, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.reshape(-1); V = v[idx]; F = np.where(f >= 0, inv[f], -1)
    # clean collapsed corners
    faces, luv, lw, lc, lm = [], [], [], [], []
    Fl = F.tolist(); seen = set()
    for i, q in enumerate(Fl):
        ks = []; ids = []
        for k in range(4):
            if q[k] >= 0 and q[k] not in ids: ids.append(q[k]); ks.append(k)
        if len(ids) < 3: continue
        key_ = (frozenset(ids), ids[0] if False else 0)
        if key_ in seen: continue
        seen.add(key_); a, b, d = V[ids[0]], V[ids[1]], V[ids[2]]
        faces.append(ids); luv += [uv[i, k] for k in ks]; lw += [w[i, k] for k in ks]; lc += [c[i, k] for k in ks]; lm.append(mats[i])
    me = bpy.data.meshes.new(name); BV = np.stack([V[:, 0], -V[:, 2], V[:, 1]], 1); me.from_pydata(BV.tolist(), [], faces); names = list(dict.fromkeys(lm))
    for n in names: me.materials.append(preview_mat(n))
    me.polygons.foreach_set('material_index', np.array([names.index(x) for x in lm], dtype=np.int32)); me.polygons.foreach_set('use_smooth', np.ones(len(faces), bool))
    luv = np.array(luv); nl = len(me.loops); fidx = np.repeat(np.arange(len(faces)), [len(x) for x in faces]); vi = np.zeros(nl, np.int32); me.loops.foreach_get('vertex_index', vi)
    pn = np.zeros(len(faces) * 3); me.polygons.foreach_get('normal', pn); pn = pn.reshape(-1, 3); GN = np.stack([pn[:, 0], pn[:, 2], -pn[:, 1]], 1)[fidx]; P = V[vi]; ax = np.abs(GN).argmax(1)
    box = np.where((ax == 1)[:, None], np.stack([P[:, 0], -P[:, 2]], 1), np.where((ax == 0)[:, None], np.stack([-P[:, 2] * np.sign(GN[:, 0]), P[:, 1]], 1), np.stack([P[:, 0] * np.sign(GN[:, 2]), P[:, 1]], 1)))
    bad = np.isnan(luv[:, 0]); luv[bad] = box[bad]
    ul = me.uv_layers.new(name='UVMap'); ul.data.foreach_set('uv', luv.astype(np.float32).ravel())
    col = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER'); lw, lc = np.array(lw), np.array(lc); col.data.foreach_set('color', np.stack([np.ones(nl), lw, lc, np.ones(nl)], 1).astype(np.float32).ravel()); me.color_attributes.active_color = col
    me.update(); me.validate(clean_customdata=False)
    if normals: set_normals(me, sharp, wn)
    return me

def set_normals(me, sharp=38, wn=True):
    me.set_sharp_from_angle(angle=math.radians(sharp))
    if wn:
        ob = bpy.data.objects.new('_wn', me); bpy.context.scene.collection.objects.link(ob); m = ob.modifiers.new('w', 'WEIGHTED_NORMAL'); m.keep_sharp = True; m.weight = 60; m.mode = 'FACE_AREA_WITH_ANGLE'
        dg = bpy.context.evaluated_depsgraph_get(); ev = ob.evaluated_get(dg); m2 = ev.to_mesh(); n = np.zeros(len(m2.loops) * 3, np.float32); m2.corner_normals.foreach_get('vector', n); ev.to_mesh_clear(); bpy.data.objects.remove(ob); me.normals_split_custom_set(n.reshape(-1, 3).tolist())

def mesh_arrays(me):
    nv, nl, nf = len(me.vertices), len(me.loops), len(me.polygons); v = np.zeros(nv * 3); me.vertices.foreach_get('co', v); v = v.reshape(-1, 3); vi = np.zeros(nl, np.int32); me.loops.foreach_get('vertex_index', vi)
    ls = np.zeros(nf, np.int32); lt = np.zeros(nf, np.int32); me.polygons.foreach_get('loop_start', ls); me.polygons.foreach_get('loop_total', lt); pn = np.zeros(nf * 3); me.polygons.foreach_get('normal', pn)
    return v, vi, ls, lt, pn.reshape(-1, 3)

def bake_ao(me, dist=2.5, samples=48, context=(), ground=None, eps=.006, inset=.12):
    """per-corner AO by Cycles on an inset copy of every face so that corners buried in a neighbour do not go black. context: [(mesh, blender Matrix)]"""
    sc = bpy.context.scene; v, vi, ls, lt, pn = mesh_arrays(me); fi = np.repeat(np.arange(len(lt)), lt); C = np.add.reduceat(v[vi], ls) / lt[:, None]; L = v[vi]; D = C[fi] - L; dl = np.linalg.norm(D, axis=1, keepdims=True)
    P = L + D * np.minimum(inset, .05 / np.maximum(dl, 1e-6)) + pn[fi] * eps
    t = bpy.data.meshes.new('_ao'); faces = [list(range(s, s + n)) for s, n in zip(ls.tolist(), lt.tolist())]; t.from_pydata(P.tolist(), [], faces); ca = t.color_attributes.new('ao', 'FLOAT_COLOR', 'CORNER'); t.color_attributes.active_color = ca; t.color_attributes.render_color_index = 0
    m = bpy.data.materials.get('_ao') or bpy.data.materials.new('_ao'); m.use_nodes = True; t.materials.append(m)
    hide = [o for o in sc.objects if not o.hide_render]
    for o in hide: o.hide_render = True
    ob = bpy.data.objects.new('_ao', t); sc.collection.objects.link(ob); tmp = [ob]
    solid = bpy.data.objects.new('_aos', me); sc.collection.objects.link(solid); tmp.append(solid)
    for cm, M in context: o = bpy.data.objects.new('_aoc', cm); o.matrix_world = M; sc.collection.objects.link(o); tmp.append(o)
    if ground is not None:
        gm = bpy.data.meshes.new('_g'); s = 60; gm.from_pydata([(-s, -s, ground), (s, -s, ground), (s, s, ground), (-s, s, ground)], [], [(0, 1, 2, 3)]); o = bpy.data.objects.new('_g', gm); sc.collection.objects.link(o); tmp.append(o)
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = samples; sc.world = sc.world or bpy.data.worlds.new('w'); sc.world.light_settings.distance = dist; sc.cycles.use_denoising = False
    bpy.context.view_layer.update()
    for o in [o for o in sc.objects if o and o.select_get()]: o.select_set(False)
    ob.select_set(True); bpy.context.view_layer.objects.active = ob; bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
    a = np.zeros(len(t.loops) * 4, np.float32); ca.data.foreach_get('color', a); ao = a.reshape(-1, 4)[:, 0]
    for o in tmp: bpy.data.objects.remove(o)
    bpy.data.meshes.remove(t)
    for o in hide: o.hide_render = False
    # average over corners at the same position with a similar normal
    key = np.concatenate([np.round(v[vi] * 1000), np.round(pn[fi] * 2)], 1).astype(np.int64); _, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.reshape(-1); s = np.bincount(inv, ao); n = np.bincount(inv); return np.clip((s / n)[inv], 0, 1)

def write_colour(me, ao, dirt=None, wear=None, ao_gain=1., cav_from_ao=.75):
    """COLOR_0: r AO, g edge wear, b cavity/dirt. dirt(p, n, ao)->extra 0..1 in game space."""
    v, vi, ls, lt, pn = mesh_arrays(me); fi = np.repeat(np.arange(len(lt)), lt); col = me.color_attributes['Col']; a = np.zeros(len(vi) * 4, np.float32); col.data.foreach_get('color', a); a = a.reshape(-1, 4)
    p = v[vi]; P = np.stack([p[:, 0], p[:, 2], -p[:, 1]], 1); n = pn[fi]; N = np.stack([n[:, 0], n[:, 2], -n[:, 1]], 1); ao = np.clip(ao ** ao_gain, 0, 1)
    hollow = a[:, 1] < -.5; ao = np.where(hollow, .10, ao)   # wear = -1 marks a painted-on recess of a low LOD: as dark as the real one
    cav = a[:, 2] + cav_from_ao * np.clip(1 - ao, 0, 1) ** 1.6 + hollow
    if dirt is not None: cav = cav + dirt(P, N, ao)
    g = a[:, 1] * np.clip(.62 + .55 * fbm(P * 3.1, 5, 2), 0, 1) * (1 - .6 * np.clip(cav, 0, 1))
    if wear is not None: g = g + wear(P, N, ao)
    g = np.where(hollow, 0, g)
    a[:, 0] = ao; a[:, 1] = np.clip(g, 0, 1); a[:, 2] = np.clip(cav, 0, 1); a[:, 3] = 1; col.data.foreach_set('color', a.ravel())

G2B = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
def bmat(pos=(0, 0, 0), ry=0., scale=1.):
    return Matrix.Translation(Vector((pos[0], -pos[2], pos[1]))) @ Matrix.Rotation(ry, 4, 'Z') @ Matrix.Scale(scale, 4)

def tri_count(me): me.calc_loop_triangles(); return len(me.loop_triangles)

def decimate(me, ratio=None, target=None, name=None, planar=None, boundary=True):
    ob = bpy.data.objects.new('_d', me); bpy.context.scene.collection.objects.link(ob); m = ob.modifiers.new('d', 'DECIMATE')
    if planar: m.decimate_type = 'DISSOLVE'; m.angle_limit = math.radians(planar); m.delimit = {'MATERIAL', 'UV', 'SHARP'}
    else: m.ratio = ratio if ratio else min(1, target / tri_count(me)); m.use_collapse_triangulate = True
    dg = bpy.context.evaluated_depsgraph_get(); out = bpy.data.meshes.new_from_object(ob.evaluated_get(dg)); out.name = name or me.name + '_d'; bpy.data.objects.remove(ob); out.validate(clean_customdata=False); return out

PIECES = {}
def piece(name, lods, col=None, empties=(), log=True, mat_col=RED):
    """register a finished piece: root empty + LOD meshes + collider + marker empties"""
    sc = bpy.context.scene; root = bpy.data.objects.new(name, None); sc.collection.objects.link(root); kids = []
    for i, me in enumerate(lods): me.name = f'{name}_LOD{i}'; o = bpy.data.objects.new(f'{name}_LOD{i}', me); o.parent = root; sc.collection.objects.link(o); kids.append(o); o.hide_render = i > 0
    if col is not None:
        cm = make_mesh(f'{name}_COL', col, wn=False, normals=False) if isinstance(col, Geo) else col; cm.name = f'{name}_COL'
        while cm.color_attributes: cm.color_attributes.remove(cm.color_attributes[0])
        while cm.uv_layers: cm.uv_layers.remove(cm.uv_layers[0])
        o = bpy.data.objects.new(f'{name}_COL', cm); o.parent = root; sc.collection.objects.link(o); o.hide_render = True; kids.append(o)
    cnt = {}
    for kind, p in empties:
        cnt[kind] = cnt.get(kind, 0) + 1; e = bpy.data.objects.new(f'{name}.{kind}.{cnt[kind]:02d}', None); e.empty_display_size = .1; e.location = (p[0], -p[2], p[1]); e.parent = root; sc.collection.objects.link(e)
    if log:
        c = np.zeros(len(lods[0].vertices) * 3); lods[0].vertices.foreach_get('co', c); c = c.reshape(-1, 3); a, b = c.min(0), c.max(0)
        print(f"PIECE {name}: tris {[tri_count(m) for m in lods]} col {tri_count(cm) if col is not None else 0}  x[{a[0]:.2f},{b[0]:.2f}] y[{a[2]:.2f},{b[2]:.2f}] z[{-b[1]:.2f},{-a[1]:.2f}] empties {len(empties)}", flush=True)
    PIECES[name] = root; return root

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.context.scene.world = bpy.data.worlds.new('w'); PIECES.clear()
def save(path): os.makedirs(os.path.dirname(path), exist_ok=True); bpy.context.preferences.filepaths.save_version = 0; bpy.ops.wm.save_as_mainfile(filepath=path, compress=True)
