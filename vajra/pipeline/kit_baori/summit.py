"""Summit pieces: river_mouth (from makara_sdf.py), pool_spout, ring_segment, ring_center, stair_wind_5, bell_post, cairn, broken_ring_a/b.   run.sh summit.py [mouth,ring,rest]"""
import sys, os, openvdb; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from parts import *
from tiers import gridm
from well import box_col

def from_arrays(name, V, F, mat, wear=None, cav=None):
    """game-space triangle/quad soup -> mesh with metre box UV and the data layer"""
    f = np.asarray(F); f = np.concatenate([f, np.full((len(f), 1), -1)], 1) if f.shape[1] == 3 else f; me = bpy.data.meshes.new(name); BV = np.stack([V[:, 0], -V[:, 2], V[:, 1]], 1)
    me.vertices.add(len(V)); me.vertices.foreach_set('co', BV.astype(np.float32).ravel()); lt = np.where(f[:, 3] >= 0, 4, 3); ls = np.concatenate([[0], np.cumsum(lt)[:-1]]); li = f.ravel(); li = li[li >= 0]
    me.loops.add(len(li)); me.loops.foreach_set('vertex_index', li.astype(np.int32)); me.polygons.add(len(f)); me.polygons.foreach_set('loop_start', ls.astype(np.int32)); me.polygons.foreach_set('loop_total', lt.astype(np.int32)); me.update(calc_edges=True); me.validate(); me.materials.append(preview_mat(mat)); me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool)); return me

def box_uv(me, scale=1.):
    v, vi, ls, lt, pn = mesh_arrays(me); fi = np.repeat(np.arange(len(lt)), lt); P = np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1)[vi]; N = np.stack([pn[:, 0], pn[:, 2], -pn[:, 1]], 1)[fi]; vn = np.zeros(len(v) * 3); me.vertices.foreach_get('normal', vn); a = np.abs(N) * np.array([1., 1.15, 1.]); ax = a.argmax(1)
    uv = np.where((ax == 1)[:, None], np.stack([P[:, 0], -P[:, 2]], 1), np.where((ax == 0)[:, None], np.stack([-P[:, 2] * np.sign(N[:, 0]), P[:, 1]], 1), np.stack([P[:, 0] * np.sign(N[:, 2]), P[:, 1]], 1))) * scale
    ul = me.uv_layers.get('UVMap') or me.uv_layers.new(name='UVMap'); ul.data.foreach_set('uv', uv.astype(np.float32).ravel())

def transfer_normals(lo, hi):
    a = bpy.data.objects.new('_lo', lo); b = bpy.data.objects.new('_hi', hi); sc = bpy.context.scene.collection.objects; sc.link(a); sc.link(b); m = a.modifiers.new('t', 'DATA_TRANSFER'); m.object = b; m.use_loop_data = True; m.data_types_loops = {'CUSTOM_NORMAL'}; m.loop_mapping = 'POLYINTERP_NEAREST'
    dg = bpy.context.evaluated_depsgraph_get(); ev = a.evaluated_get(dg); t = ev.to_mesh(); n = np.zeros(len(t.loops) * 3, np.float32); t.corner_normals.foreach_get('vector', n); ev.to_mesh_clear(); bpy.data.objects.remove(a); bpy.data.objects.remove(b); lo.normals_split_custom_set(n.reshape(-1, 3).tolist())

def sample(A, o, h, P):  # nearest-ish trilinear sample of a grid at game-space points
    q = np.clip((P - o) / h, 0, np.array(A.shape) - 1.001); i = q.astype(int); f = q - i; r = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1): r = r + A[i[:, 0] + a, i[:, 1] + b, i[:, 2] + c].astype(np.float32) * (f[:, 0] if a else 1 - f[:, 0]) * (f[:, 1] if b else 1 - f[:, 1]) * (f[:, 2] if c else 1 - f[:, 2])
    return r

def mouth(path, targets=(58000, 15000, 3500)):
    d = np.load(path); S, o, h = d['sdf'], d['origin'], float(d['h']); g = openvdb.FloatGrid(); g.background = 3 * h; g.copyFromArray(np.clip(S, -3 * h, 3 * h).astype(np.float32)); v, q = g.convertToQuads(); V = v * h + o; print('mouth hi', len(V), len(q), flush=True)
    V[:, 1] = np.maximum(V[:, 1], 0); hi = from_arrays('mouth_hi', V, q[:, ::-1], SCHIST); vv, vi, ls, lt, pn = mesh_arrays(hi); C = np.stack([vv[:, 0], vv[:, 2], -vv[:, 1]], 1)
    # outward test
    k = len(pn) // 2; samp = sample(S, o, h, np.stack([pn[:, 0], pn[:, 2], -pn[:, 1]], 1)[::97] * h * 1.5 + C[vi[ls[::97]]]); 
    if np.median(samp) < 0: hi.flip_normals()
    # throw away the underside
    import bmesh; bm = bmesh.new(); bm.from_mesh(hi); bmesh.ops.delete(bm, geom=[f for f in bm.faces if max(vt.co.z for vt in f.verts) < .02], context='FACES'); bm.to_mesh(hi); bm.free(); lods = []; src = hi
    for i, t in enumerate(targets):
        lo = decimate(src, target=t, name=f'river_mouth_LOD{i}'); box_uv(lo); lo.polygons.foreach_set('use_smooth', np.ones(len(lo.polygons), bool)); 
        if not lo.color_attributes.get('Col'): lo.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
        set_normals(lo, 60, False); transfer_normals(lo, hi); vv, vi, ls, lt, pn = mesh_arrays(lo); P = np.stack([vv[:, 0], vv[:, 2], -vv[:, 1]], 1)[vi]
        ao = bake_ao(lo, 3.0, 64 if i == 0 else 24, [], -.002, eps=.03); cu = sample(d['curv'], o, h, P); bg = sample(d['big'], o, h, P); k0 = np.zeros(len(vi) * 4, np.float32); col = lo.color_attributes['Col']
        n = fbm(P * .8, 61, 3); st = fbm(P * np.array([3.2, .14, 3.2]), 63, 3); wear = np.clip((cu - .006) / .035, 0, 1) * .9 + np.clip(bg / .16, 0, 1) * .25; cav = np.clip((-cu - .004) / .03, 0, 1) * .8 + np.clip(-bg / .14, 0, 1) * .35 + .5 * (1 - ao) ** 1.6 + .25 * np.clip(n, 0, 1) + .35 * np.clip(st, 0, 1) * (P[:, 1] < 7)
        deep = sstep(-.6, -2.4, P[:, 2]) * (np.abs(P[:, 0]) < 1.55) * (P[:, 1] < 4.9) * (P[:, 1] > .7) * (P[:, 2] > -4.0); ao = ao * (1 - .85 * deep)   # the gullet runs on into the dark
        tongue = (np.abs(P[:, 0]) < 1.3 + .3 * n) * (P[:, 1] < 2.6) * (P[:, 1] > .3); cav = cav + .45 * tongue * np.clip(1 - P[:, 1] / 2.8, 0, 1)
        a = np.stack([ao, np.clip(wear, 0, 1), np.clip(cav, 0, 1), np.ones_like(ao)], 1); col.data.foreach_set('color', a.astype(np.float32).ravel()); lo.color_attributes.active_color = col; lods.append(lo); src = lo if i else src
    return lods

# ---------- the ring ----------
A0 = math.pi / 16; TOP = .8
def pol(r, a, y): return np.stack([np.asarray(r) * np.sin(a), np.broadcast_to(y, np.broadcast(np.asarray(r), np.asarray(a)).shape), np.asarray(r) * np.cos(a)], -1)
def age(v):
    """wind has eaten the relief unevenly: 0.35 where it is nearly gone, 1 where it is crisp"""
    n = fbm(v * np.array([.42, 0, .42]) + 3.1, 71, 3); return .30 + .70 * sstep(-.34, .10, n)
def relief(g, P, base, mat, wear, cav, lod, hint=(0, 1, 0)):
    k = age(P.reshape(-1, 3)).reshape(P.shape[:2]) if lod < 2 else np.full(P.shape[:2], .9); Q = P.copy(); Q[..., 1] = base + (P[..., 1] - base) * k + (.010 * fbm(P * 2.3, 73, 3) if lod == 0 else 0); gridm(g, Q, mat, hint, None, wear * (.3 + .7 * k), np.clip(cav + (1 - k) * .25, 0, 1))
def petal(g, r0, r1, ac, ha, y, h, lod, half=0, veins=True):
    """one lotus petal lying on the ring, base at r0, tip at r1, half angle ha. half: -1/+1 keeps only that side (the joint cuts it)"""
    U = {0: [-1, -.97, -.86, -.76, -.60, -.30, -.06, 0, .06, .30, .60, .76, .86, .97, 1], 1: [-1, -.86, -.62, 0, .62, .86, 1], 2: [-1, -.8, 0, .8, 1]}[min(lod, 2)]; U = np.array(U, float)
    if half: U = U[U <= 0] if half < 0 else U[U >= 0]
    V = np.linspace(0, 1, (12, 7, 4)[min(lod, 2)]) ** .92; u, v = np.meshgrid(U, V, indexing='ij'); sh = np.clip(1 - np.clip((v - .38) / .62, 0, 1) ** 2.1, 0, 1) ** .72 * (.80 + .20 * np.sin(np.clip(v / .45, 0, 1) * math.pi / 2)); au = np.abs(u)
    rim = np.where(au > .97, 0, np.where(au > .74, 1., .28 + .30 * (1 - (au / .74) ** 2))); rim = np.where((au >= .6) & (au < .75), .22, rim); spine = np.exp(-(u / .05) ** 2) * .35 * veins; end = np.clip((1 - v) / .10, 0, 1) ** .6; root = np.clip(v / .06, 0, 1); H = h * (rim * (.35 + .65 * v) + spine * (1 - v)) * end * root
    a = ac + u * sh * ha * (1 if 1 else 0); r = r0 + (r1 - r0) * (v + .05 * (1 - au ** 2) * 0); P = pol(r, a, 0); P[..., 1] = y + H; W = np.where((au > .74) & (au < .97), .85, .10) * end; C = np.where((au >= .58) & (au < .77), .75, .15) + (au > .96) * .7 + (v < .08) * .4; relief(g, P, y, SCHIST, W, np.clip(C, 0, 1), lod)
def slabs(g, r0, r1, na, nr, lod, y=TOP, mat=GNEISS, seed=1, a0=-A0, a1=A0, sub=4):
    """a course of worn paving with open joints in polar coordinates"""
    rng = np.random.default_rng(seed); RR = np.linspace(r0, r1, nr + 1)
    for b in range(nr):
        E = np.linspace(a0, a1, na + 1); E[1:-1] += rng.uniform(-.12, .12, na - 1) * (a1 - a0) / na if lod == 0 else 0
        for i in range(na):
            if lod == 0:
                j = .010; ja = j / ((r0 + r1) / 2); e = .035; r = np.concatenate([[RR[b] + j, RR[b] + j + e], np.linspace(RR[b] + j + e, RR[b + 1] - j - e, sub + 1)[1:-1], [RR[b + 1] - j - e, RR[b + 1] - j]]); a = np.concatenate([[E[i] + ja, E[i] + ja * 4], np.linspace(E[i] + ja * 4, E[i + 1] - ja * 4, sub + 1)[1:-1], [E[i + 1] - ja * 4, E[i + 1] - ja]]); R, A = np.meshgrid(r, a, indexing='ij'); P = pol(R, A, 0.); Y = y + rng.uniform(-.018, .010) + .022 * fbm(P * .9, 77, 3) + .008 * fbm(P * 4, 79, 2); W = np.zeros_like(R)
                for k in (0, -1): Y[k] -= .030; Y[:, k] -= .030; W[k] = 1; W[:, k] = 1
                if rng.random() < .3: p, q = rng.choice([0, -1], 2); Y[p, q] -= .07; W[p, q] = 1
                P[..., 1] = Y; gridm(g, P, mat, (0, 1, 0), None, W * .9, np.full_like(R, rng.uniform(.05, .3)))
            else: r = np.array([RR[b], RR[b + 1]]); a = np.linspace(E[i], E[i + 1], 3 if lod == 1 else 2); R, A = np.meshgrid(r, a, indexing='ij'); gridm(g, pol(R, A, y - .004), mat, (0, 1, 0), None, np.full_like(R, .1), np.full_like(R, .2))
def band(g, r0, r1, row, lod, y=TOP, h=.05, scale=None, a0=-A0, a1=A0, rep=None):
    """raised carved band following the ring, trim row mapped radially"""
    n = (16, 6, 3)[min(lod, 2)]; a = np.linspace(a0, a1, n + 1); rm = (r0 + r1) / 2; L = rm * (a1 - a0); sc = scale or (r1 - r0) / .5; rep = rep or max(1, round(L / (4 * sc) * 2)) / 2; u = (a - a0) / (a1 - a0) * rep; vt = (lambda t: tband(row[1], t)) if isinstance(row, tuple) else (lambda t: trow(row, t))
    prof = [(r0, -.05, 1), (r0 + .02, h * .8, 1), (r0 + .05, h, 0), (r1 - .05, h, 0), (r1 - .02, h * .8, 1), (r1, -.05, 1)] if lod < 2 else [(r0, h, 0), (r1, h, 0)]
    for (ra, ya, _), (rb, yb, _) in zip(prof[:-1], prof[1:]):
        P = np.stack([pol(ra, a, y + ya), pol(rb, a, y + yb)], 1); flat = ya == yb; uv = np.stack([np.stack([u, np.full(n + 1, vt(.97))], 1), np.stack([u, np.full(n + 1, vt(.03))], 1)], 1) if flat else None; k = age(P.reshape(-1, 3)).reshape(n + 1, 2); P[..., 1] = y + (P[..., 1] - y) * k; grid(g, P, TRIMG if flat else SCHIST, (0, 1, 0), uv, wear=0. if flat else .8, cav=.1 if flat else .35)
def star(g, r, a, s, lod, y=TOP):
    if lod == 2 and s < .2: return
    n = (18 if s > .14 else 12 if s > .07 else 8, 7, 5)[lod]; h = min(1., s / .14) ; p = [(s * 1.62, -.006), (s * 1.55, .026 * h), (s * 1.28, .028 * h), (s * 1.18, -.004), (s * 1.02, -.004), (s * .90, .030 * h), (s * .50, .046 * h), (0, .050 * h)] if lod == 0 else [(s * 1.5, 0), (s * 1.35, .026 * h), (s, .008), (0, .046 * h)] if lod == 1 else [(s * 1.4, 0), (0, .04 * h)]
    c = pol(r, a, y); k = Geo(); lathe(k, p, n, SCHIST, tuple(c), wear=[.4, .8, .2, 0, .3, .7, .9] if lod == 0 else .4, cav=[.6, .1, .8, .9, .3, 0, 0] if lod == 0 else .2); g.merge(k)
def line(g, p, q, w, lod, y=TOP):
    if lod == 2: return
    d = q - p; L = np.linalg.norm(d); d = d / L; n = np.array([-d[1], d[0]]); k = max(2, int(L / .35)) if lod == 0 else 1; T = np.linspace(0, L, k + 1); P = np.array([[(*(p + d * t + n * o),) for o in (-w, -w * .55, w * .55, w)] for t in T]); X = np.stack([P[..., 0], np.broadcast_to(np.array([y - .006, y + .030, y + .030, y - .006]), P.shape[:2]), P[..., 1]], -1); relief(g, X, y, SCHIST, np.broadcast_to(np.array([.3, 1, 1, .3]), P.shape[:2]).copy(), np.broadcast_to(np.array([.8, 0, 0, .8]), P.shape[:2]).copy(), 1)
SAPTARISHI = [(-1.75, .55), (-1.05, .75), (-.45, .42), (.18, .20), (.30, -.62), (1.32, -.72), (1.42, .22)]; SAPT_E = [(0, 1), (1, 2), (2, 3), (3, 4), (4, 5), (5, 6), (6, 3)]
KRITTIKA = [(0, 0), (.42, .22), (.78, -.05), (.36, -.32), (-.30, -.36), (-.34, .30)]; KRIT_E = [(0, 1), (1, 2), (2, 3), (3, 0), (0, 4), (0, 5)]
ROHINI = [(0, -.75), (-.34, -.1), (-.66, .6), (.36, .02), (.78, .74)]; ROH_E = [(0, 1), (1, 2), (0, 3), (3, 4)]
def ring_segment(g, lod):
    base = Geo(); P = np.stack([pol(14.02, np.linspace(-A0, A0, 7), TOP - .055), pol(31.98, np.linspace(-A0, A0, 7), TOP - .055)], 0); grid(g, P, GNEISS, (0, 1, 0), cav=.95)
    for a in (-A0, A0): grid(g, np.stack([pol(13.98, np.linspace(a - .0025, a + .0025, 2), TOP - .07), pol(31.95, np.linspace(a - .0025, a + .0025, 2), TOP - .07)], 0), GNEISS, (0, 1, 0), cav=1.)   # lip under the seam, so no sky can sparkle through
    slabs(g, 14.55, 18.55, 2, 1, lod, TOP - .01, GNEISS, 3); slabs(g, 19.25, 24.55, 3, 2, lod, TOP, GNEISS, 5); slabs(g, 25.25, 31.3, 3, 1, lod, TOP - .01, GNEISS, 9, sub=5)
    for i in (range(1, 4) if lod < 2 else ()): petal(g, 27.2, 31.22, -A0 + 2 * A0 * i / 4, A0 / 4 * .62, TOP - .005, .055, lod, 0, False)
    if lod < 2: petal(g, 27.2, 31.22, -A0, A0 / 4 * .62, TOP - .005, .055, lod, 1, False); petal(g, 27.2, 31.22, A0, A0 / 4 * .62, TOP - .005, .055, lod, -1, False)
    for i in range(4): petal(g, 25.35, 30.75, -A0 + 2 * A0 * (i + .5) / 4, A0 / 4 * .97, TOP + .004, .105, lod)
    for i in range(3): petal(g, 14.7, 18.4, -A0 + 2 * A0 * (i + .5) / 3, A0 / 3 * .95, TOP + .002, .085, lod)
    band(g, 18.6, 19.2, 2, lod); band(g, 24.6, 25.2, 0, lod)
    # raised orbits and the constellations between them
    for r in (20.05, 23.75):
        if lod < 2: n = 12 if lod == 0 else 5; a = np.linspace(-A0, A0, n + 1); X = np.stack([pol(r + o, a, TOP + h) for o, h in ((-.06, -.004), (-.03, .028), (.03, .028), (.06, -.004))], 1); relief(g, X, TOP, SCHIST, np.broadcast_to(np.array([.3, 1, 1, .3]), X.shape[:2]).copy(), np.broadcast_to(np.array([.8, 0, 0, .8]), X.shape[:2]).copy(), 1)
    for S, E, ac, rc, sc, rt in ((SAPTARISHI, SAPT_E, -.035, 22.0, 1.0, .12), (KRITTIKA, KRIT_E, .128, 22.7, .85, .5), (ROHINI, ROH_E, .128, 21.0, .78, -.2), (KRITTIKA, KRIT_E, -.150, 21.1, .55, 2.1)):
        c = np.array([rc * math.sin(ac), rc * math.cos(ac)]); R = np.array([[math.cos(rt), -math.sin(rt)], [math.sin(rt), math.cos(rt)]]); Q = (np.array(S) * sc) @ R.T + c
        for i, j in E: d = (Q[j] - Q[i]) / np.linalg.norm(Q[j] - Q[i]); line(g, Q[i] + d * (.27 if sc > .6 else .17), Q[j] - d * (.27 if sc > .6 else .17), .042, lod)
        for i, q in enumerate(Q): star(g, math.hypot(*q), math.atan2(q[0], q[1]), (.185 if i % 3 == 0 else .145) * (1 if sc > .6 else .62), lod)
    rng = np.random.default_rng(17)
    for _ in range(22 if lod == 0 else 0):  # field stars: shallow drilled cups
        c = pol(rng.uniform(20.35, 23.45), rng.uniform(-A0 * .95, A0 * .95), TOP); s_ = rng.uniform(.035, .06); lathe(g, [(s_ * 1.5, -.004), (s_ * 1.25, .012), (s_, .010), (s_ * .5, .003), (0, .002)], 8, SCHIST, tuple(c), wear=[.6, .9, .2, 0], cav=[.3, 0, .8, 1.])
    # kerbs, inner and outer
    n = 8 if lod == 0 else 4 if lod == 1 else 2; a = np.linspace(-A0, A0, n + 1)
    for prof in ([(14.0, 0, 0, .8), (14.0, TOP - .30, .1, .4), (14.05, TOP - .27, .9, .1), (14.05, TOP + .02, .3, .1), (14.09, TOP + .06, 1, 0), (14.42, TOP + .06, .5, .1), (14.5, TOP + .03, 1, .2), (14.52, TOP - .04, 0, .9)], [(31.3, TOP - .04, 0, .9), (31.33, TOP + .03, 1, .2), (31.42, TOP + .055, .5, 0), (31.9, TOP + .045, .9, 0), (32.0, TOP - .05, .9, .1), (32.0, 0, 0, .7)]):
        p = prof if lod < 2 else [prof[0], prof[len(prof) // 2], prof[-1]]; X = np.stack([pol(r, a, y) for r, y, _, _ in p], 1); X[..., 1] += .012 * fbm(X * 1.7, 83, 2) * (X[..., 1] > .5) if lod == 0 else 0
        k = Geo(); grid(k, X, GNEISS, None, None, np.broadcast_to(np.array([q[2] for q in p], float), X.shape[:2]).copy(), np.broadcast_to(np.array([q[3] for q in p], float), X.shape[:2]).copy()); v, f, u, m, w, c = k.arrays(); fn = face_normals(v, f)
        if fn[:, 1].sum() < 0: f, w, c = f[:, ::-1], w[:, ::-1], c[:, ::-1]
        g.add(v, f, m, None, w, c)
def ring_center(g, lod):
    """14 m disc: worn lotus of sixteen and eight petals round a shallow offering bowl; same pivot and top as the ring"""
    full = 2 * math.pi
    def ringbase(r0, r1, y, n): a = np.linspace(0, full, n + 1); grid(g, np.stack([pol(r0, a, y), pol(r1, a, y)], 0), GNEISS, (0, 1, 0), cav=.95)
    ringbase(.0, 14.0, TOP - .055, 32 if lod == 0 else 16)
    for r0, r1, na, sd in ((9.9, 13.95, 16, 21), (5.6, 9.2, 10, 22), (1.7, 5.5, 8, 23)): slabs(g, r0, r1, na, 1, lod, TOP - .01, GNEISS, sd, 0, full, 3)
    for i in range(16): petal(g, 10.0, 13.85, full * (i + .5) / 16, full / 32 * .96, TOP, .095, lod)
    for i in range(16): petal(g, 5.8, 9.15, full * i / 16, full / 32 * .95, TOP, .08, lod)
    for i in range(8): petal(g, 1.75, 5.5, full * (i + .5) / 8, full / 16 * .96, TOP, .09, lod)
    k = Geo(); band(k, 9.25, 9.85, 2, 0 if lod == 0 else lod, a0=0, a1=full, rep=11); g.merge(k)
    lathe(g, [(1.72, TOP - .04), (1.68, TOP + .06), (1.5, TOP + .09), (1.38, TOP + .07), (1.30, TOP - .02), (.7, TOP - .10), (.0, TOP - .12)], (40, 16, 8)[lod], SCHIST, wear=[.8, .9, .8, .5, .1, 0], cav=[.3, 0, .1, .5, .7, .9])
def ring_col():
    g = Geo(); a = np.linspace(-A0 - .002, A0 + .002, 5); grid(g, np.stack([pol(13.95, a, TOP), pol(32.0, a, TOP)], 0), GNEISS, (0, 1, 0)); grid(g, np.stack([pol(32., a, 0), pol(32., a, TOP)], 0), GNEISS, (0, 0, 1)); grid(g, np.stack([pol(14., a, 0), pol(14., a, TOP)], 0), GNEISS, (0, 0, -1)); return g
def stone_dirt(P, N, ao): n = fbm(P * .55, 91, 4); return .10 + .42 * np.clip(n + .05, 0, 1) + .12 * np.clip(fbm(P * 3, 93, 2), 0, 1)

def finish2(name, fn, col, dist, ground=-.002, ctx=lambda me: [], sharp=40, samples=48, dirt=stone_dirt, cc=GNEISS):
    lods, em = [], []
    for l in range(3): g = Geo(); fn(g, l); em = em or g.empties; me = make_mesh(name, g, sharp=sharp); write_colour(me, bake_ao(me, dist, samples if l == 0 else 24, ctx(me), ground), dirt); lods.append(me)
    piece(name, lods, col, em); return lods

# ---------- rock-cut stair, posts, cairns ----------
def stair_wind(g, lod):
    """5 x 3 x 5.4 m flight hewn from the ridge: 15 treads of 0.2 x 0.36 m, climbs toward -z, rough rock shoulders"""
    n = 15; rng = np.random.default_rng(31); nx = (16, 5, 1)[lod]; hw = 2.02
    for k in range(n):
        z0 = 2.7 - k * .36; y0 = k * .2; y1 = y0 + .2; X = np.linspace(-hw - .15, hw + .15, nx + 1); 
        if lod == 0: X[1:-1] += rng.uniform(-.06, .06, nx - 1)
        q = np.stack([X, np.full_like(X, k * 3.7), X * 0], 1); wob = .045 * fbm(q * 1.1, 33, 3) if lod < 2 else X * 0; dish = .035 * np.exp(-((X - .25 * math.sin(k * 1.3)) / .8) ** 2) if lod < 2 else X * 0; chip = np.where(rng.random(nx + 1) < .2, rng.uniform(.03, .09, nx + 1), 0) if lod == 0 else X * 0; tl = rng.normal(0, .016) * X / 2 if lod == 0 else 0
        if lod == 0: wob = wob + rng.normal(0, .035) * X / 2; br = rng.integers(0, nx - 4); chip[br:br + 4] += (rng.random() < .35) * np.array([.05, .13, .11, .04])   # skewed by hand, now and then a broken lip
        pr = [(z0 - .035, y0 - .05, 0), (z0 - .02, y1 - .06, 0), (z0, y1 - .025, 1), (z0 - .035, y1, .9), (z0 - .20, y1 + .005, .1), (z0 - .56, y1 + .005, 0)] if lod == 0 else [(z0 - .02, y0 - .02, 0), (z0 - .01, y1 - .02, .7), (z0 - .04, y1, .7), (z0 - .40, y1, 0)] if lod == 1 else [(z0 - .01, y0, .2), (z0 - .01, y1, .5), (z0 - .38, y1, 0)]
        P = np.zeros((nx + 1, len(pr), 3)); W = np.zeros(P.shape[:2]); C = np.zeros(P.shape[:2])
        for j, (z, y, w) in enumerate(pr): f = 1 if (j == 2 or (j == 3 and lod == 0)) else 0; low = j == 0; P[:, j] = np.stack([X, y - (0 if low else dish) - chip * .5 * (j in (2, 3)) + (0 if low else tl), z + (0 if j >= len(pr) - 1 else wob) - chip * f], 1); W[:, j] = w; C[:, j] = .8 if low else (.45 if j == len(pr) - 1 else .1)
        gridm(g, P, GNEISS, (0, .6, 1), None, W, C)
    # shoulders: a bank of split, level-bedded blocks either side; their skirts reach 1.3 m under the path so the flight can sit in a slope
    for s in (-1, 1):
        z = 2.7; a_, b_ = sorted((s * 1.95, s * 2.40)); poly(g, [(a_, -.04, 2.7), (b_, -.04, 2.7), (b_, 2.96, -2.7), (a_, 2.96, -2.7)], GNEISS, (0, 1, .5), cav=1.)   # bed behind the joints
        while z > -2.69:
            L = min(rng.uniform(.45, 1.15), z + 2.7); L = z + 2.7 if z + 2.7 - L < .35 else L; ym = (2.7 - z + L / 2) / 5.4 * 3.; top = ym + rng.uniform(.18, .50) + .10 * (rng.random() < .25); xi = rng.uniform(1.90, 2.06); xo = rng.uniform(2.40, 2.5)
            a_, b_ = sorted((s * xi, s * xo)); hewn(g, (a_, (2.7 - z) / 5.4 * 3. - 1.3, z - L - .03), (b_, top, z + .03), rng.uniform(0, 90), lod)
            if lod < 2 and rng.random() < .55:  # a loose slab lying on the bank
                w = rng.uniform(.12, .2); c = (s * rng.uniform(2.12, 2.28), top - .02, z - L * rng.uniform(.3, .7)); hewn(g, (c[0] - w, c[1], c[2] - w * 1.3), (c[0] + w, c[1] + rng.uniform(.07, .16), c[2] + w * 1.3), rng.uniform(0, 90), 1)
            z -= L
def hewn(g, lo, hi, seed, lod):
    """a split rock: box with soft arrises, bedding ledges and a broken surface; no underside"""
    lo, hi = np.array(lo, float), np.array(hi, float); c, h = (lo + hi) / 2, (hi - lo) / 2; u = ([-1, -.84, -.3, .32, .86, 1], [-1, -.1, 1], [-1, 1])[lod]; U, V = np.meshgrid(u, u, indexing='ij'); O = np.ones_like(U)
    for ax, sg in ((1, 1), (0, 1), (0, -1), (2, 1), (2, -1)):
        p = np.zeros(U.shape + (3,)); o = [i for i in range(3) if i != ax]; p[..., ax] = sg; p[..., o[0]] = U; p[..., o[1]] = V; e = np.abs(p) > .95; k = e.sum(-1)
        q = p * (1 - .11 * ((k >= 2)[..., None] & e)) if lod < 2 else p; w = c + q * h; n = w + seed * 7.3
        if lod < 2:
            d = .11 * fbm(n * 1.7, 71, 3)[..., None] * np.array([.8, .5, .8]); bed = np.round(w[..., 1] / .17 + .8 * fbm(n * .9, 73, 2)) ; led = .045 * np.sin(bed * 12.9898 + seed); w = w + d * np.minimum(1, h * 3); m = (np.abs(p[..., 1]) < .9); w[..., 0] += led * np.sign(p[..., 0]) * m * (ax != 1); w[..., 2] += .6 * led * np.sign(p[..., 2]) * m * (ax != 1)
        w[..., 0] = np.clip(w[..., 0], -2.5, 2.5); w[..., 2] = np.clip(w[..., 2], -2.74, 2.74); hint = [0, 0, 0]; hint[ax] = sg; grid(g, w, GNEISS, tuple(hint), None, np.where(k >= 2, .75, .1), np.clip(.15 + .5 * (p[..., 1] < 0), 0, 1))
def stair_col():
    g = Geo(); h = 2.5; poly(g, [(-h, 0, 2.7), (h, 0, 2.7), (h, 3, -2.7), (-h, 3, -2.7)], GNEISS, (0, 1, .5)); 
    for s in (-1, 1): a, b = sorted((s * 2.1, s * 2.5)); q = [(a, .5, 2.7), (b, .5, 2.7), (b, 3.5, -2.7), (a, 3.5, -2.7)]; poly(g, q, GNEISS, (0, 1, .5)); i = s * 2.1; poly(g, [(i, 0, 2.7), (i, .5, 2.7), (i, 3.5, -2.7), (i, 3, -2.7)], GNEISS, (-s, 0, 0)); o = s * 2.5; poly(g, [(o, -.1, 2.7), (o, .5, 2.7), (o, 3.5, -2.7), (o, -.1, -2.7)], GNEISS, (s, 0, 0))
    return g

def bell_post(g, lod):
    """0.6 x 3.2 x 0.6 standing stone pierced by a cusped window where a bronze bell hangs"""
    ch = .025 if lod == 0 else 0; k = Geo(); cbox(k, (0, .14, 0), (.60, .28, .60), ch, SCHIST, 'xXYzZ'); cbox(k, (0, .33, 0), (.50, .12, .50), ch, SCHIST, 'xXYzZ')
    if lod < 2:
        for i in range(4): q = Geo(); s = .20; poly(q, [(-s, .39, s), (s, .39, s), (s, 1.55, s), (-s, 1.55, s)], TRIMG, (0, 0, 1), TILE(3, .16)); k.merge(q, ry=i * math.pi / 2)
        cbox(k, (0, 1.60, 0), (.48, .10, .48), ch, SCHIST, 'xXyYzZ')
        for s in (1, -1): q = Geo(); arch_wall(q, -.21, .21, 1.65, 2.72, .15, .0, cusp_arch(.28, .84, .5, 5 if lod == 0 else 1, .1 if lod == 0 else 0, 3), 0, 1.72, SCHIST, back=False, wear_edge=False); k.merge(q, ry=0 if s > 0 else math.pi)
        for s in (-1, 1): poly(k, [(s * .21, 1.65, .15), (s * .21, 1.65, -.15), (s * .21, 2.72, -.15), (s * .21, 2.72, .15)], SCHIST, (s, 0, 0))
        lathe(k, [(.0, 2.52), (.018, 2.50), (.02, 2.45), (.05, 2.43), (.075, 2.38), (.082, 2.22), (.095, 2.12), (.118, 2.05), (.122, 2.03), (.112, 2.03), (.09, 2.10), (.0, 2.36)][::-1], 20 if lod == 0 else 10, BRONZE, wear=([.3] * 6 + [.8, .9, .6, 0, 0])[::-1], cav=([.3] * 3 + [.1] * 5 + [.4, .8, 1])[::-1]); lathe(k, [(.0, 1.985), (.022, 2.02), (.008, 2.04), (.008, 2.34), (.0, 2.36)], 8, BRONZE)
    else: cbox(k, (0, 1.55, 0), (.40, 2.34, .34), 0, SCHIST, 'xXzZ')
    cbox(k, (0, 2.76, 0), (.52, .09, .44), ch, SCHIST, 'xXyYzZ'); lathe(k, [(.24, 2.80), (.26, 2.86), (.16, 2.93), (.12, 2.95), (.17, 3.00), (.15, 3.07), (.05, 3.13), (.0, 3.2)], (16, 8, 5)[lod], SCHIST, wear=.4); g.merge(k)
    if lod == 0: g.v = [v + np.stack([.012 * fbm(v * 3 + 9 * i, 95 + i, 3) * (v[:, 1] < 2.0) for i in range(3)], 1) * np.array([1, .3, 1]) for v in g.v]
    g.empty('socket', (0, 2.52, 0))

def rock(g, c, s, seed, lod, ry=0., tilt=(0, 0), mat=GNEISS):
    n, m = ((14, 8), (8, 5), (5, 3))[lod]; a = np.linspace(0, 2 * math.pi, n + 1); b = np.linspace(0, math.pi, m + 1); A, B = np.meshgrid(a, b, indexing='ij'); sg = lambda v, e: np.sign(v) * np.abs(v) ** e; P = np.stack([sg(np.sin(B), .62) * sg(np.sin(A), .8), sg(np.cos(B), .55), sg(np.sin(B), .62) * sg(np.cos(A), .8)], -1); q = P.reshape(-1, 3); q = q * (1 + .22 * fbm(q * 1.1 + seed, seed, 3))[:, None]
    for i in range(5): r = np.random.default_rng(seed * 7 + i); d = r.normal(size=3); d /= np.linalg.norm(d); h = (q @ d) - r.uniform(.62, .85); q = q - np.maximum(h, 0)[:, None] * d * .92   # flat fracture faces
    q = q * np.array(s) / 2; cx, sx = math.cos(tilt[0]), math.sin(tilt[0]); cz, sz = math.cos(tilt[1]), math.sin(tilt[1]); q = np.stack([q[:, 0], q[:, 1] * cx - q[:, 2] * sx, q[:, 1] * sx + q[:, 2] * cx], 1); q = np.stack([q[:, 0] * cz - q[:, 1] * sz, q[:, 0] * sz + q[:, 1] * cz, q[:, 2]], 1); q = xf(q, c, ry); P = q.reshape(P.shape); k = Geo(); grid(k, P, mat, center=c); v, f, u, mm, w, cc = k.arrays(); fn = face_normals(v, f); keep = np.linalg.norm(fn, axis=1) > 1e-9; g.add(v, f[keep], mm[keep], None, .25, .1)
def cairn(g, lod):
    y = 0.; rng = np.random.default_rng(77); L = [(.95, .26, .80), (.80, .22, .72), (.70, .24, .58), (.62, .16, .55), (.46, .20, .44), (.42, .12, .36), (.30, .15, .27), (.22, .10, .20), (.13, .12, .12)]
    for i, (a, h, b) in enumerate(L): rock(g, (rng.normal(0, .02), y + h / 2 * .92, rng.normal(0, .02)), (a, h, b), 11 + i, lod if i < 6 else max(lod, 1), rng.uniform(0, 6), rng.normal(0, .05, 2), SCREE if i % 3 == 1 else GNEISS); y += h * .86
    for i in range(7 if lod == 0 else 4 if lod == 1 else 0): a = i * .9 + .3; r = rng.uniform(.52, .72); s = rng.uniform(.14, .30); rock(g, (r * math.sin(a), s * .28, r * math.cos(a)), (s * 1.3, s * .7, s), 40 + i, max(lod, 1), a, (.1, .1), SCREE)

def spout_stele(g, lod):
    ch = .02 if lod == 0 else 0; cbox(g, (0, .06, 0), (1.3, .12, 1.2), ch, RED, 'xXYzZ'); cbox(g, (0, .98, -.45), (1.20, 1.76, .26), ch, RED, 'xXyYzZ')
    for s_ in (-1, 1): cbox(g, (s_ * .55, .98, -.29), (.14, 1.72, .10), ch * .6, RED, 'xXyYZ')
    if lod < 2:
        poly(g, [(-.47, .62, -.315), (.47, .62, -.315), (.47, 1.72, -.315), (-.47, 1.72, -.315)], TRIM, (0, 0, 1), TILE(0, .02), cav=.3); sweep(g, [(-.31, 1.86), (-.24, 1.87), (-.20, 1.98), (-.24, 2.04), (-.58, 2.04)], -.68, .68, 1, [RED, TRIM, RED, RED], [None, (trow(0, .95), trow(0, .1)), None, None], [.4, 0, 1, .4], None, scale=.3, cap0=RED, cap1=RED)
    else: cbox(g, (0, 1.95, -.42), (1.36, .18, .34), 0, RED)
    # trough
    for (c, s_) in (((0, .31, .52), (1.16, .40, .13)), ((-.515, .31, .08), (.13, .40, .76)), ((.515, .31, .08), (.13, .40, .76))): cbox(g, c, s_, ch, RED, 'xXYzZ')
    poly(g, [(-.46, .20, -.32), (.46, .20, -.32), (.46, .20, .46), (-.46, .20, .46)], RED, (0, 1, 0), cav=1.); lod < 2 and poly(g, [(-.5, .16, .588), (.5, .16, .588), (.5, .46, .588), (-.5, .46, .588)], TRIM, (0, 0, 1), [(0, trow(1, .98)), (.25, trow(1, .98)), (.25, trow(1, .02)), (0, trow(1, .02))], cav=.2)
def broken(name, me, cx, cz, rx, rz, seed, target):
    """a fractured block of the ring: sample the carved top, cut it with noisy planes in a small volume, mesh and decimate"""
    from mathutils.bvhtree import BVHTree
    h = .036; v, vi, ls, lt, pn = mesh_arrays(me); bvh = BVHTree.FromPolygons(v.tolist(), [vi[s:s + n].tolist() for s, n in zip(ls, lt)]); X = np.arange(-rx - .2, rx + .2, h); Z = np.arange(-rz - .2, rz + .2, h); T = np.zeros((len(X), len(Z)))
    for i, x in enumerate(X):
        for j, z in enumerate(Z): p = bvh.ray_cast((cx + x, -(cz + z), 2.), (0, 0, -1)); T[i, j] = p[0].z if p[0] is not None else TOP
    Y = np.arange(-.12, 1.1, h); XX, YY, ZZ = np.meshgrid(X, Y, Z, indexing='ij'); P = np.stack([XX, YY, ZZ], -1); d = YY - T[:, None, :]; rng = np.random.default_rng(seed)
    n1 = fbm(P * 1.6 + seed, seed, 4); n2 = fbm(P * np.array([5, 9, 5]) + seed, seed + 3, 2); K = 7
    for i in range(K): a = 2 * math.pi * (i + rng.uniform(-.3, .3)) / K; r = 1 / math.sqrt((math.sin(a) / rx) ** 2 + (math.cos(a) / rz) ** 2) * rng.uniform(.78, .98); lean = rng.uniform(-.35, .35); q = XX * math.sin(a) + ZZ * math.cos(a) - r + lean * (YY - .5) + .13 * n1 + .035 * n2; d = np.maximum(d, q * .9)
    d = np.maximum(d, -(YY - .10 - .10 * n1 - .03 * n2)); g = openvdb.FloatGrid(); g.background = .2; g.copyFromArray(np.clip(d, -.12, .12).astype(np.float32)); vv, q = g.convertToQuads(); V = vv * h + np.array([X[0], Y[0], Z[0]]); V[:, 1] -= V[:, 1].min(); hi = from_arrays(name, V, q[:, ::-1], GNEISS); v, vi, ls, lt, pn = mesh_arrays(hi); C = np.add.reduceat(v[vi], ls) / lt[:, None]
    if ((C - C.mean(0)) * pn).sum() < 0: hi.flip_normals()
    out = []; src = hi
    for i, t in enumerate(target):
        lo = decimate(src, target=t, name=name); box_uv(lo); lo.polygons.foreach_set('use_smooth', np.ones(len(lo.polygons), bool)); set_normals(lo, 45, False); transfer_normals(lo, hi) if i == 0 else None; ca = lo.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER'); lo.color_attributes.active_color = ca; ca.data.foreach_set('color', np.tile([1, .15, 0, 1], len(lo.loops)).astype(np.float32)); write_colour(lo, bake_ao(lo, 1., 48 if i == 0 else 24, [], -.002, eps=.02), stone_dirt); src = lo; out.append(lo)
    c = Geo(); cbox(c, (0, .37, 0), (rx * 1.55, .74, rz * 1.55), 0, GNEISS); piece(name, out, c)

if __name__ == '__main__':
    what = (sys.argv[sys.argv.index('--') + 1].split(',') if '--' in sys.argv and len(sys.argv) > sys.argv.index('--') + 1 else ['mouth', 'ring', 'rest'])
    if 'mouth' in what:
        reset(); L = mouth(SCRATCH + '/makara.npz'); B = [((0, .35, 0), (1.9, .7, 9.)), ((0, 6.6, -1.4), (4.6, 3.4, 5.4)), ((0, 6.6, 2.6), (2.2, 2.2, 2.6)), ((0, 8.6, 3.2), (1.1, 1.8, 1.8)), ((0, 5.2, -2.9), (7.2, 7.8, .9)), ((0, 5., -4.), (6.6, 5., 1.))]
        for s in (-1, 1): B += [((s * 1.75, .85, .6), (1.3, 1.9, 6.6)), ((s * 2.5, 3.4, -2.6), (1.8, 5.6, 3.6)), ((s * 3.2, 1., -2.9), (1.6, 2.4, 1.4))]
        piece('river_mouth', L, box_col(B), [('fx', (0, 1.3, 4.4)), ('fx', (0, 2.2, -3.6)), ('lamp', (0, 3., -1.5)), ('socket', (0, 6.0, 3.6))]); save(SCRATCH + '/part_mouth.blend')
    if 'ring' in what:
        reset(); seg = finish2('ring_segment', ring_segment, ring_col(), 1.2, None, lambda me: [(me, bmat(ry=s * math.pi / 8)) for s in (-1, 1)])
        c = Geo(); a = np.linspace(0, 2 * math.pi, 65); grid(c, np.stack([pol(0., a, TOP), pol(14.0, a, TOP)], 0), GNEISS, (0, 1, 0)); finish2('ring_center', ring_center, c, 1.2, None)
        broken('broken_ring_a', seg[0], .9, 28.4, 2.3, 1.9, 5, (4200, 1300, 320)); broken('broken_ring_b', seg[0], -1.6, 21.9, 1.5, 1.25, 8, (2600, 800, 220)); save(SCRATCH + '/part_ring.blend')
    if 'rest' in what:
        reset(); finish2('stair_wind_5', stair_wind, stair_col(), 1.6, None, lambda me: [(me, bmat((0, 3 * s, -5.4 * s))) for s in (-1, 1)], 50)
        finish2('bell_post', bell_post, box_col([((0, .2, 0), (.6, .4, .6)), ((0, 1.7, 0), (.42, 2.7, .42))]), 1.)
        c = Geo(); lathe(c, [(.55, 0), (.45, .5), (.22, 1.1), (0, 1.45)], 8, GNEISS); finish2('cairn', cairn, c, .8, sharp=32)
        with bpy.data.libraries.load(SCRATCH + '/part_mouth.blend') as (a, b): b.meshes = ['river_mouth_LOD1']
        L = []; prev = None
        for i, t in enumerate((10000, 2600, 420)):  # the river's makara again, small, on a carved stele with a trough
            m = decimate(b.meshes[0] if i == 0 else prev, target=t, name='spout'); prev = m
            if i == 0: m.transform(Matrix.Translation((0, -.02, .78)) @ Matrix.Scale(.112, 4))
            vv, vi, ls, lt, pn = mesh_arrays(m); V = np.stack([vv[:, 0], vv[:, 2], -vv[:, 1]], 1); F = np.array([list(vi[q:q + n]) + [-1] * (4 - n) for q, n in zip(ls, lt)]); g = Geo(); spout_stele(g, i); g.add(V, F, RED, None, .25, .15); me = make_mesh('pool_spout', g, sharp=48); write_colour(me, bake_ao(me, 1., 48 if i == 0 else 24, [], -.002), lambda P, N, ao: .22 + .5 * sstep(.75, .1, P[:, 1] + .1 * fbm(P * 4, 3, 2)) + .3 * (np.abs(P[:, 0]) < .3) * (P[:, 2] > -.2) * (P[:, 1] < 1.1)); L.append(me)
        piece('pool_spout', L, box_col([((0, 1.02, -.45), (1.3, 2.04, .3)), ((0, .25, .15), (1.2, .5, .9)), ((0, 1.3, .1), (.8, .9, .9))]), [('fx', (0, .98, .5))])
        save(SCRATCH + '/part_rest.blend')
