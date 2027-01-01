"""Vritra's head, from the sculpt to the game.
  blender -b -P bake_head.py -- mesh sculpt.npz mesh.npz [tris]      polygonise, reduce, unwrap
  python bake_head.py bake sculpt.npz mesh.npz outdir size            bake normal, AO, colour, roughness from the volume; write ../tex/vritra_head.bin + _col _nrm _arm .ktx2
vritra_head.bin: 'VRHD', uint32 JSON length, JSON {v, i, attrs:[{name, type, size, off, norm}], ...}, payload.  arig = (jaw weight, lid: 0.5 none, >0.5 upper, <0.5 lower, tongue 0..1, part 0 skin 1 eye 2 lid 3 tongue, signed by x)"""
import sys, os, math, json, numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]

def mesh(src, dst, tris='36000'):
    import bpy, openvdb
    z = np.load(src); D = z['D'].astype(np.float32); h = float(z['h']); lo = z['lo']; g = openvdb.FloatGrid(float(D.max())); g.copyFromArray(np.clip(D, -4 * h, 4 * h), tolerance=0); P, T, Q = g.convertToPolygons(0.0, 0.0); P = P * h + lo; print('raw', len(P), len(Q))
    me = bpy.data.meshes.new('h'); F4 = np.asarray(Q); me.vertices.add(len(P)); me.vertices.foreach_set('co', P.astype(np.float32).ravel()); me.loops.add(F4.size); me.loops.foreach_set('vertex_index', F4.astype(np.int32).ravel()); me.polygons.add(len(F4)); me.polygons.foreach_set('loop_start', np.arange(0, F4.size, 4, dtype=np.int32)); me.polygons.foreach_set('loop_total', np.full(len(F4), 4, np.int32)); me.update(); me.validate()
    o = bpy.data.objects.new('h', me); bpy.context.collection.objects.link(o); bpy.context.view_layer.objects.active = o; o.select_set(True)
    # the far back sits inside the neck: drop it; drop loose crumbs
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.separate(type='LOOSE'); bpy.ops.object.mode_set(mode='OBJECT'); L = sorted(bpy.context.selected_objects, key=lambda q: -len(q.data.vertices)); print('pieces', [len(q.data.vertices) for q in L[:5]])
    for q in L[1:]: bpy.data.objects.remove(q)
    o = L[0]; bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    m = o.modifiers.new('d', 'DECIMATE'); m.ratio = int(tris) / (len(o.data.polygons) * 2); m.use_collapse_triangulate = True; bpy.ops.object.modifier_apply(modifier='d'); print('tris', len(o.data.polygons))
    me = o.data; me.shade_smooth(); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(74), margin_method='FRACTION', island_margin=.0016, area_weight=.4, correct_aspect=True, scale_to_bounds=False); bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, rotate_method='ANY', scale=True, margin_method='FRACTION', margin=.0022, shape_method='CONCAVE'); bpy.ops.object.mode_set(mode='OBJECT')
    n = len(me.polygons); vi = np.zeros(n * 3, np.int32); me.loops.foreach_get('vertex_index', vi); uv = np.zeros(n * 6, np.float32); me.uv_layers[0].data.foreach_get('uv', uv); co = np.zeros(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co); no = np.zeros(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('normal', no)
    a = uv.reshape(-1, 3, 2); ar = np.abs(np.cross(a[:, 1] - a[:, 0], a[:, 2] - a[:, 0])).sum() / 2; print('uv fill', ar, a.min(), a.max()); np.savez(dst, co=co.reshape(-1, 3), no=no.reshape(-1, 3), vi=vi.reshape(-1, 3), uv=uv.reshape(-1, 2))

# ------------------------------------------------------------------------------------------------ extras built by hand: eyes, lids, tongue
MAIN = .90  # the sculpt takes the upper 90 % of the sheet in v
def grid_mesh(fn, nu, nv, rect, flip=False):
    u, v = np.meshgrid(np.linspace(0, 1, nu), np.linspace(0, 1, nv)); P, A = fn(u.ravel(), v.ravel()); i = np.arange((nu - 1) * (nv - 1)); a = i // (nu - 1) * nu + i % (nu - 1); T = np.stack([a, a + 1, a + nu, a + 1, a + nu + 1, a + nu], 1).reshape(-1, 3); T = T[:, ::-1] if flip else T
    N = np.zeros_like(P); f = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); [np.add.at(N, T[:, k], f) for k in range(3)]; N /= np.maximum(1e-9, np.linalg.norm(N, axis=1, keepdims=True)); U = np.stack([rect[0] + (rect[2] - rect[0]) * u.ravel(), rect[1] + (rect[3] - rect[1]) * v.ravel()], 1); return P, N, U, A, T
def eye_frame(s):
    d = np.array([s * .86, .10, .50]); d /= np.linalg.norm(d); x = np.cross((0, 1, 0), d); x /= np.linalg.norm(x); return np.stack([x, np.cross(d, x), d], 1)   # columns: right, up, out
def extras(EYE, ER):
    out = []; RE, RL, RT = (.005, .905, .095, .995), (.105, .905, .355, .995), (.365, .905, .995, .995)
    for s in (1, -1):
        c = EYE * (s, 1, 1); M = eye_frame(s)
        def eye(u, v): r = v * 1.9; a = u * 2 * np.pi; L = np.stack([np.sin(r) * np.cos(a), np.sin(r) * np.sin(a), np.cos(r)], 1); return c + (L * ER) @ M.T, np.tile([0, .5, 0, 1], (len(u), 1))
        P, N, U, A, T = grid_mesh(eye, 29, 12, RE); r = np.linspace(0, 1, 12).repeat(29); a = np.tile(np.linspace(0, 1, 29), 12) * 2 * np.pi; U = np.stack([.05 + .0445 * r * np.cos(a), .95 + .0445 * r * np.sin(a)], 1); N = P - c; N /= np.linalg.norm(N, axis=1, keepdims=True); out.append((P, N, U, A, T[:, [0, 2, 1]] if np.cross(P[T[40, 1]] - P[T[40, 0]], P[T[40, 2]] - P[T[40, 0]]) @ N[T[40, 0]] < 0 else T, s))
        for up, r0, hw in ((1, 1.085, 1.42), (-1, 1.06, 1.30)):
            def lid(u, v, up=up, r0=r0): # a shell that turns about the axis through the corners of the eye; v 0 edge, 1 far back. Drawn fully shut, head.js opens it
                a = (u - .5) * np.pi * .94; e = (v ** 1.15) * 1.75 - (.10 if up > 0 else -.34); rr = ER * (r0 + .07 * np.exp(-(v * 9) ** 2) + .012 * np.sin(v * 21 + np.sin(u * 7) * .7) * (1 - v)); el = e * np.cos(a) ** .35; L = np.stack([np.sin(a), np.cos(a) * np.sin(el) * up, np.cos(a) * np.cos(el)], 1); return c + (L * rr[:, None]) @ M.T, np.stack([0 * u, .5 + up * (.5 - 0 * v), v, 0 * u + 2], 1)
            P, N, U, A, T = grid_mesh(lid, 21, 11, (RL[0] + (.126 if up < 0 else 0), RL[1], RL[2] - (.126 if up > 0 else 0), RL[3])); k = len(T) // 2
            if ((np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]) * (P[T[:, 0]] - c)).sum(1)).mean() < 0: T = T[:, [0, 2, 1]]; N = -N
            out.append((P, N, U, A, T, s))
    def tongue(u, v):  # closed loop in u, along v; two tips
        t = v; z = 1.1 + 5.9 * t; w = .50 * (1 - t ** 3 * .75) * np.minimum(1, (1 - t) * 14) ** .5 + .01; th = .13 * (1 - .6 * t) * np.minimum(1, (1 - t) * 14) ** .5 + .006; a = u * 2 * np.pi; x = np.cos(a) * w; f = np.clip((t - .74) / .26, 0, 1); side = np.sign(np.cos(a)) + (np.cos(a) == 0); x = np.where(f > 0, side * (f * .42 + np.abs(np.cos(a)) * w * (1 - .62 * f)), x); y = np.sin(a) * th - .035 * np.exp(-(x / .07) ** 2) * (np.sin(a) > 0) * (1 - f); return np.stack([x, -.66 + y - .10 * t, z], 1), np.stack([0 * u + 1, 0 * u + .5, t, 0 * u + 3], 1)
    P, N, U, A, T = grid_mesh(lambda u, v: tongue(v, u), 30, 21, RT); 
    if (N[:, 1] * (P[:, 1] + .66 + .10 * A[:, 2])).sum() < 0: T = T[:, [0, 2, 1]]; N = -N
    out.append((P, N, U, A, T, 0)); return out

def bake(src, msh, outdir, size='2048'):
    from numba import njit, prange
    from scipy.ndimage import distance_transform_edt, map_coordinates
    from scipy.spatial import cKDTree
    sys.path.insert(0, HERE); sys.path.insert(0, os.path.join(HERE, '../../../../../pipeline/textures')); import sculpt_head as SH; from clay import Vol, fbm_arr, ss; import tex as X; from fetch import CACHE; from encode import encode
    n = int(size); os.makedirs(outdir, exist_ok=True); z = np.load(src); V = Vol.__new__(Vol); V.D = z['D'].astype(np.float32); V.lo = z['lo']; V.h = float(z['h']); V.n = V.D.shape; q = float(z['wh']); EYE, ER, HINGE = z['eye'], float(z['er']), z['hinge']; OPEN = math.radians(float(z['open'])); S, SR = z['S'], z['SR']
    coarse = lambda A, P: map_coordinates(A, ((P - V.lo) / q).T, order=1, mode='nearest')
    m = np.load(msh); co, no, vi, uv = m['co'].astype(float), m['no'].astype(float), m['vi'], m['uv'].astype(float).copy(); uv[:, 1] *= MAIN
    if (V.normal(co[vi[::50, 0]]) * no[vi[::50, 0]]).sum(1).mean() < 0: vi = vi[:, ::-1]; uv = uv.reshape(-1, 3, 2)[:, ::-1].reshape(-1, 2); no = -no
    key = np.concatenate([vi.reshape(-1, 1), np.round(uv * 65535).astype(np.int64)], 1); uq, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); P = co[vi.ravel()[first]]; N = no[vi.ravel()[first]]; U = uv[first]; T = inv.reshape(-1, 3); W = coarse(z['W'], P); ins = ((SH.reg(P, None) <= 0) & (P[:, 2] > -3) & (coarse(z['toothD'], P) > .04) & (coarse(z['hornD'], P) > .05)).astype(float); ARIG = np.stack([W, 0 * W + .5, ins, 0 * W], 1); SGN = np.zeros(len(P)); parts = np.zeros(len(T), int)
    for (p, nn, uu, aa, tt, s) in extras(EYE, ER): 
        if aa[0, 3] == 3: aa = aa.copy()
        T = np.vstack([T, tt + len(P)]); P = np.vstack([P, p]); N = np.vstack([N, nn]); U = np.vstack([U, uu]); ARIG = np.vstack([ARIG, aa]); SGN = np.concatenate([SGN, np.full(len(p), s)]); parts = np.concatenate([parts, np.full(len(tt), int(aa[0, 3]))])
    print('verts', len(P), 'tris', len(T)); nmain = (parts == 0).sum()

    @njit(cache=False)
    def raster(T, U, n, ID, B0, B1, lim):
        for t in range(lim):
            a, b, c = U[T[t, 0]] * n - .5, U[T[t, 1]] * n - .5, U[T[t, 2]] * n - .5; d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
            if abs(d) < 1e-12: continue
            x0 = max(0, int(min(a[0], b[0], c[0]) - 1)); x1 = min(n - 1, int(max(a[0], b[0], c[0]) + 2)); y0 = max(0, int(min(a[1], b[1], c[1]) - 1)); y1 = min(n - 1, int(max(a[1], b[1], c[1]) + 2)); e = .75 / math.sqrt(abs(d))
            for y in range(y0, y1 + 1):
                for x in range(x0, x1 + 1):
                    u = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / d; v = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / d; lo = min(u, v, 1 - u - v)
                    if lo < -e: continue
                    if ID[y, x] >= 0 and lo < 0: continue
                    ID[y, x] = t; B0[y, x] = u; B1[y, x] = v
    ID = np.full((n, n), -1, np.int64); B0 = np.zeros((n, n)); B1 = np.zeros((n, n)); raster(T, U, n, ID, B0, B1, nmain); ok = ID >= 0; print('texels', ok.mean())
    t = ID[ok]; b0, b1 = B0[ok][:, None], B1[ok][:, None]; A, B, C = T[t, 0], T[t, 1], T[t, 2]; Pl = P[A] * (1 - b0 - b1) + P[B] * b0 + P[C] * b1; Nl = N[A] * (1 - b0 - b1) + N[B] * b0 + N[C] * b1; Nl /= np.linalg.norm(Nl, axis=1, keepdims=True)
    # find the sculpted surface along the normal
    d0 = V.at(Pl); Ph = Pl.copy(); 
    for _ in range(7): d = V.at(Ph); Ph -= Nl * np.clip(d * .8, -.04, .04)[:, None]
    far = np.linalg.norm(Ph - Pl, axis=1) > .16; Ph[far] = Pl[far]; nh = V.normal(Ph, 1.1); nh[(nh * Nl).sum(1) < .05] = Nl[(nh * Nl).sum(1) < .05]
    ao = np.ones(len(Ph)); 
    for (dd, k) in ((.07, .30), (.18, .45), (.45, .55), (1.1, .55), (2.2, .35)): ao *= 1 - k * (1 - np.clip(V.at(Ph + nh * dd) / dd, 0, 1))
    cav = np.clip(1 - V.at(Ph + nh * .10) / .10, 0, 1) * .6 + np.clip(1 - V.at(Ph + nh * .05) / .05, 0, 1) * .6; conv = np.clip(-V.at(Ph - nh * .09) / .09, 0, 1.3); edge = np.clip((.90 - conv) * 3., 0, 1)
    # stone: every plate its own patch of the scan
    M_ = 1024; scan = os.path.join(CACHE, 'marble_cliff_05') + '/'; RC = X.oklab(X.rgb(scan + 'col.jpg', M_)); RC = RC - X.blur(RC, 60); RH = X.norm01(X.gray(scan + 'hgt.png', M_)); RH = RH - X.blur(RH, 90)
    dS, kS = cKDTree(S).query(Ph, 2, workers=2); reg = SH.reg(Ph, None); plate = (reg > 0); R = np.random.default_rng(9).random((len(S) + 1, 8)); k = np.where(plate, kS[:, 0], len(S)); sn = V.normal(S, 4); ax = np.abs(np.where(plate[:, None], sn[kS[:, 0]], Nl)) ** 6; ax = np.where(plate[:, None], (ax == ax.max(1, keepdims=True)) * 1., ax / ax.sum(1, keepdims=True))
    def samp(img, p):
        o = 0
        for a, (i, j) in enumerate(((2, 1), (0, 2), (0, 1))):
            w = ax[:, a]; I = np.where(w > .01)[0]
            if not len(I): continue
            x = (p[I, i] / 3.4 + R[k[I], 0] * 7 + a * .37) * M_; y = (p[I, j] / 3.4 + R[k[I], 1] * 7) * M_; xi = np.floor(x).astype(int); yi = np.floor(y).astype(int); fx = x - xi; fy = y - yi
            if img.ndim == 3: fx = fx[:, None]; fy = fy[:, None]
            g = lambda u, v: img[(yi + v) % M_, (xi + u) % M_]; r = (g(0, 0) * (1 - fx) + g(1, 0) * fx) * (1 - fy) + (g(0, 1) * (1 - fx) + g(1, 1) * fx) * fy; r = r * (w[I][:, None] if img.ndim == 3 else w[I])
            if isinstance(o, int): o = np.zeros((len(p),) + r.shape[1:])
            o[I] += r
        return o
    horn = 1 - ss(.02, .07, coarse(z['hornD'], Ph)); tooth = 1 - ss(.01, .06, coarse(z['toothD'], Ph)); inside = (~plate & (Ph[:, 2] > -3)).astype(float) * (1 - tooth) * (1 - horn); inside *= ss(.0, .18, .18 + 0 * inside)
    amp = .055 * (1 - .85 * tooth) * (1 - .45 * horn) * (1 - .75 * inside); t1 = np.cross(nh, np.where(np.abs(nh[:, 1:2]) < .9, [[0, 1., 0]], [[1., 0, 0]])); t1 /= np.linalg.norm(t1, axis=1, keepdims=True); t2 = np.cross(nh, t1); e = .007; h0 = samp(RH, Ph); g1 = (samp(RH, Ph + t1 * e) - h0) / e; g2 = (samp(RH, Ph + t2 * e) - h0) / e; nh = nh - (t1 * (g1 * amp)[:, None] + t2 * (g2 * amp)[:, None]); nh /= np.linalg.norm(nh, axis=1, keepdims=True); rc = samp(RC, Ph)
    # into the tangent frame the renderer derives from screen derivatives
    e1 = P[B] - P[A]; e2 = P[C] - P[A]; u1 = U[B] - U[A]; u2 = U[C] - U[A]; c2 = np.cross(e2, Nl); c1 = np.cross(Nl, e1); TT = c2 * u1[:, :1] + c1 * u2[:, :1]; BB = c2 * u1[:, 1:] + c1 * u2[:, 1:]; sc = 1 / np.sqrt(np.maximum((TT ** 2).sum(1), (BB ** 2).sum(1)) + 1e-30)[:, None]; TT *= sc; BB *= sc
    Mt = np.stack([TT, BB, Nl], 2); det = np.linalg.det(Mt); bad = np.abs(det) < 1e-3; Mt[bad] = np.eye(3); nt = np.linalg.solve(Mt, nh[:, :, None])[:, :, 0]; nt[bad] = (0, 0, 1); nt[:, 2] = np.maximum(nt[:, 2], .12); nt /= np.linalg.norm(nt, axis=1, keepdims=True)
    # colour, in the palette of the body
    L = lambda h: X.oklab(X.hexc(h)[None])[0]; mixc = lambda a, b, t: a + (b - a) * np.clip(t, 0, 1)[:, None]; a = coarse(z['W'], Ph) * OPEN; yc = HINGE[1] + (Ph[:, 1] - HINGE[1]) * np.cos(a) + (Ph[:, 2] - HINGE[2]) * np.sin(a); jw = coarse(z['W'], Ph)
    f1 = fbm_arr(Ph * 1.0, .55, 4, 11); f2 = fbm_arr(Ph * 1.0, 2.3, 4, 12); f3 = fbm_arr(Ph * 1.0, 9., 3, 13)
    under = ss(.35, -.75, nh[:, 1] * .6 + Nl[:, 1] * .6) * ss(.2, -1.2, yc); top = ss(.1, 1.1, Nl[:, 1]) * ss(.2, 1.6, yc)
    c = np.tile(L('#5f574c'), (len(Ph), 1)); c = mixc(c, L('#3b3733'), top * .85); c = mixc(c, L('#9a8b74'), under * .8); pr = R[k]; c[:, 0] += (pr[:, 6] - .5) * .10 * plate; c[:, 2] += (pr[:, 7] - .5) * .012 * plate; c += rc * np.array([1.0, .45, .55]) * (1 - .7 * tooth)[:, None]
    lipz = np.abs(yc + .5) < .55; c = mixc(c, L('#847561'), lipz * ss(2., 4., Ph[:, 2]) * .35 * plate); ed = np.linalg.norm(Ph * (1, 1, 1) * np.where(Ph[:, :1] < 0, [[-1, 1, 1]], [[1, 1, 1]]) - EYE, axis=1); c = mixc(c, L('#2c2622'), ss(1.25, .55, ed) * .75)                         # dark hollows round the eyes
    # horns, teeth, mouth
    hl = np.clip((3.0 - Ph[:, 2]) / 6.8, 0, 1); ch = mixc(np.tile(L('#2e2a27'), (len(Ph), 1)), L('#9b8d78'), ss(.35, 1., hl + f2 * .12)) + rc * .8; ch = mixc(ch, L('#8a7a62'), cav * .7); c = mixc(c, ch, horn)
    tl = ss(.0, 1.6, np.abs(yc + .55)); ct = mixc(np.tile(L('#6a4f33'), (len(Ph), 1)), L('#d9cdb2'), tl * 1.3 + f2 * .2) + rc * .4; ct = mixc(ct, L('#2b1e14'), ss(.55, .95, cav) * .6); c = mixc(c, ct, tooth)
    deep = ss(5.5, .5, Ph[:, 2]); ci = mixc(np.tile(L('#5a4038'), (len(Ph), 1)), L('#241a19'), deep * .9 + cav * .3) + rc * .35; ci[:, 0] += f2 * .05; ci = mixc(ci, L('#8d7f6c'), ss(.25, .7, f2 + .1) * .35 * (1 - deep)); c = mixc(c, ci, inside)
    rim = edge * (1 - tooth) * (1 - inside); c = mixc(c, L('#aea48f'), rim * .38 * (.5 + f3)); dust = np.clip(ss(.25, .85, cav) * .8 + ss(.1, .9, Nl[:, 1] + f2 * .6) * .22, 0, 1) * (1 - tooth * .7) * (1 - inside); c = mixc(c, L('#97805f'), dust * .5)
    # tears: salt and verdigris, from the eye to the corner of the mouth and off the jaw
    ax_, zz, yy = np.abs(Ph[:, 0]), Ph[:, 2], Ph[:, 1]; tear = 0
    for (z0, z1, w) in ((4.05, 4.62, .16), (3.55, 3.60, .13), (4.45, 4.95, .07), (3.0, 2.9, .07)): zc = z0 + (z1 - z0) * np.clip((.7 - yy) / 1.5, 0, 1) + f1 * .22; tear = np.maximum(tear, np.exp(-((zz - zc) / (w * (1 + .6 * f2))) ** 2))
    tear = tear * ss(.95, .55, yy) * ss(-2.9, -.7, yy) * ss(.85, 1.15, ax_) * (1 - inside) * (1 - tooth) * np.clip(Nl[:, 0] * np.sign(Ph[:, 0]) * 1.5 + .1, 0, 1); c = mixc(c, L('#d3ccba'), tear * (.55 + .5 * f3 + .3 * f2)); c = mixc(c, L('#7f9c93'), tear * ss(.3, .8, cav + f3 * .4) * .5)
    c = mixc(c, L('#120e0b'), ss(.72, 1.05, cav) * .75 * (1 - tooth)); c[:, 0] = np.clip(c[:, 0], .07, .94); rgb = X.unlab(c.astype(np.float32))
    ro = .60 + .25 * dust + .10 * tear - .20 * rim * (1 - dust) - .06 * under + f3 * .05; ro = ro * (1 - horn) + horn * (.42 + .25 * cav + .1 * f3 + .5 * np.abs(rc[:, 0])); ro = ro * (1 - tooth) + tooth * (.26 + .25 * (1 - np.clip(tl, 0, 1)) + .1 * f3); ro = ro * (1 - inside) + inside * (.24 + .2 * f2 + .18 * (1 - deep)); ro = np.clip(ro, .14, .97)
    IMC = np.zeros((n, n, 3)); IMN = np.zeros((n, n, 3)); IMN[..., 2] = 1; IMA = np.zeros((n, n, 3)); IMA[..., 0] = 1; IMA[..., 1] = .7; IMC[ok] = rgb; IMN[ok] = nt; IMA[ok] = np.stack([np.clip(ao, .03, 1), ro, .35 + 0 * ro], 1); IMA[ok, 2] = np.clip(.5 + .5 * (conv - .9) - .4 * cav, 0, 1)
    idx = distance_transform_edt(~ok, return_distances=False, return_indices=True); IMC = IMC[tuple(idx)]; IMN = IMN[tuple(idx)]; IMA = IMA[tuple(idx)]
    # extras: eye disc, lids, tongue
    yy, xx = np.mgrid[0:n, 0:n]; u = (xx + .5) / n; v = (yy + .5) / n; strip = v > MAIN + .0015; nz = lambda f, o, s: fbm_arr(np.stack([u[strip] * f, v[strip] * f, 0 * u[strip] + s], 1), 1., o, s); us, vs = u[strip], v[strip]; CE = np.zeros((len(us), 3)); AE = np.tile([1., .5, .3], (len(us), 1)); NE = np.tile([0., 0, 1.], (len(us), 1)); fa, fb = nz(60, 4, 3), nz(240, 4, 4)
    dx, dy = (us - .05) / .0445, (vs - .95) / .0445; r = np.hypot(dx, dy); an = np.arctan2(dy, dx); w = us < .10; iris = ss(.56, .50, r); slit = np.sqrt((dx / .085) ** 2 + (dy / .43) ** 2); fib = fbm_arr(np.stack([np.cos(an) * 5, np.sin(an) * 5, r * 2.2], 1), 1., 4, 5)
    ce = mixc(np.tile(L('#8d8779'), (len(us), 1)), L('#6b5a4c'), ss(.5, 1.2, r + fa * .4)); ce = mixc(ce, L('#c9c3a6'), iris); ce = mixc(ce, L('#a98d4c'), iris * ss(.42, .16, r) * .75); ce[:, 0] += fib * .16 * iris; ce = mixc(ce, L('#3a3226'), iris * ss(.44, .54, r) * .8); ce = mixc(ce, L('#07090a'), ss(1.12, .92, slit + fib * .05)); ce = mixc(ce, L('#b9bfba'), ss(.05, .6, fa) * .28)   # old, clouded
    CE[w] = ce[w]; AE[w] = np.stack([np.ones(w.sum()), .10 + .10 * np.clip(fa[w], 0, 1), 0 * us[w]], 1)
    w = (us >= .10) & (us < .36); vv = (vs - .905) / .09; fold = np.sin(vv * 34 + fa * 3.0); cl = mixc(np.tile(L('#4c443b'), (len(us), 1)), L('#2b2521'), ss(.3, 0, vv) * .8); cl[:, 0] += fold * .035 + fb * .05; cl = mixc(cl, L('#8f8066'), ss(.3, 1., -fold + fb) * .3); CE[w] = cl[w]; AE[w] = np.stack([np.clip(.75 + .25 * fold, 0, 1)[w], .52 + .2 * np.clip(fb[w], 0, 1), .4 + 0 * us[w]], 1); gv = -np.cos(vv * 34 + fa * 3.) * .35; NE[w] = np.stack([fb[w] * .2, gv[w], np.ones(w.sum())], 1)
    w = us >= .36; tu = (us - .365) / .63; cg = mixc(np.tile(L('#54363a'), (len(us), 1)), L('#2a1d24'), ss(.5, 1, tu)); cg[:, 0] += fa * .05 + fb * .04; CE[w] = cg[w]; AE[w] = np.stack([np.ones(w.sum()), .22 + .14 * np.clip(fb[w] + .5, 0, 1), .4 + 0 * us[w]], 1); NE[w] = np.stack([fb[w] * .25, fa[w] * .2, np.ones(w.sum())], 1)
    CE[:, 0] = np.clip(CE[:, 0], .03, .95); NE /= np.linalg.norm(NE, axis=1, keepdims=True); IMC[strip] = X.unlab(CE.astype(np.float32)); IMA[strip] = AE; IMN[strip] = NE
    for kn, im in dict(col=IMC, nrm=IMN * .5 + .5, arm=IMA).items(): X.save(f'{outdir}/vritra_head_{kn}.png', im[::-1].astype(np.float32))
    # mesh file
    idxT = T.astype(np.uint16 if len(P) < 65536 else np.uint32); AR = np.clip(np.round(np.column_stack([ARIG[:, 0] * 255, ARIG[:, 1] * 255, ARIG[:, 2] * 255, ARIG[:, 3] * 40 + (SGN > 0) * 20]), 0), 0, 255).astype(np.uint8)
    blob = b''; at = []
    for name, arr, sz, norm in (('position', P.astype(np.float32), 3, 0), ('normal', np.column_stack([np.clip(np.round(N * 32767), -32767, 32767), 0 * N[:, 0]]).astype(np.int16), 4, 1), ('uv', np.round(np.clip(U, 0, 1) * 65535).astype(np.uint16), 2, 1), ('arig', AR, 4, 1), ('index', idxT, 1, 0)):
        while len(blob) % 4: blob += b'\0'
        at.append(dict(name=name, type=arr.dtype.name, size=sz, norm=norm, off=len(blob), count=arr.size)); blob += arr.tobytes()
    meta = dict(v=len(P), i=idxT.size, attrs=at, open=math.degrees(OPEN), hinge=HINGE.tolist(), eye=EYE.tolist(), er=ER, frame=eye_frame(1).T.tolist()); js = json.dumps(meta).encode(); js += b' ' * (-len(js) % 4)
    DST = os.path.join(HERE, '../tex'); open(f'{DST}/vritra_head.bin', 'wb').write(b'VRHD' + np.uint32(len(js)).tobytes() + js + blob); print('bin', (len(js) + len(blob)) / 1e6, 'MB')
    for kn, ql in dict(col=200, nrm=230, arm=160).items(): encode(f'{outdir}/vritra_head_{kn}.png', f'{DST}/vritra_head_{kn}.ktx2', kn, ['--encode', 'basis-lz', '--clevel', '1', '--qlevel', str(ql)]); print(kn, os.path.getsize(f'{DST}/vritra_head_{kn}.ktx2') / 1e6)

if argv: dict(mesh=mesh, bake=bake)[argv[0]](*argv[1:])
