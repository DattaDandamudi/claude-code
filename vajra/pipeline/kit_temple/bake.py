"""Geo -> render-ready buffers: buried-triangle removal, area-weighted split normals, AO/edge/cavity in COLOR_0 (embree), dedup. Plus a fast preview ray tracer."""
import numpy as np
from math import pi
from embreex import rtcore_scene as rtcs
from embreex.mesh_construction import TriangleMesh
import tk

def scene_of(V, T_): s = rtcs.EmbreeScene(); m = TriangleMesh(s, np.ascontiguousarray(V, np.float32), np.ascontiguousarray(T_, np.int32)); s._keep = m if hasattr(s, '_keep') else None; return s
class Rays:
    def __init__(s, V, T_):
        s.sc = rtcs.EmbreeScene(); s.V = np.ascontiguousarray(V, np.float32); s.T = np.ascontiguousarray(T_, np.int32); s.m = TriangleMesh(s.sc, s.V, s.T); P = V[T_]; n = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]); s.fn = (n / np.maximum(1e-20, np.linalg.norm(n, axis=1, keepdims=True))).astype(np.float32)
    def cast(s, o, d, far=1e9):
        r = s.sc.run(o.astype(np.float32), d.astype(np.float32), dists=np.full(len(o), far, np.float32), output=1); return r['primID'].astype(np.int64), r['tfar'], r['u'], r['v']

def hemi(n, k, seed=0):
    """k cosine-distributed stratified directions per normal."""
    rng = np.random.default_rng(seed); N = len(n); i = np.arange(k); u = (i + .5) / k; ph = i * 2.399963 + rng.random(N)[:, None] * 2 * pi; r = np.sqrt(u)[None]; z = np.sqrt(1 - u)[None]; x = r * np.cos(ph); y = r * np.sin(ph)
    s = np.where(n[:, 2:3] >= 0, 1., -1.); a = -1 / (s + n[:, 2:3]); b = n[:, 0:1] * n[:, 1:2] * a; t1 = np.concatenate([1 + s * n[:, 0:1] ** 2 * a, s * b, -s * n[:, 0:1]], 1); t2 = np.concatenate([b, s + n[:, 1:2] ** 2 * a, -n[:, 1:2]], 1)
    return x[..., None] * t1[:, None] + y[..., None] * t2[:, None] + z[..., None] * n[:, None]

def mix(*cols):
    """Order-dependent splitmix64 over integer columns: 64-bit keys that do not collide at the few-million scale used here."""
    h = np.zeros(len(cols[0]), np.uint64)
    with np.errstate(over='ignore'):
        for c in cols:
            h = h + c.astype(np.int64).astype(np.uint64) + np.uint64(0x9E3779B97F4A7C15); h = (h ^ (h >> np.uint64(30))) * np.uint64(0xBF58476D1CE4E5B9); h = (h ^ (h >> np.uint64(27))) * np.uint64(0x94D049BB133111EB); h = h ^ (h >> np.uint64(31))
    return h
def weld_ids(part, v): q = np.round(v * 2e4).astype(np.int64); return np.unique(mix(q[:, 0], q[:, 1], q[:, 2], part), return_inverse=True)[1]

def _solid(t): return t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])] # welding can collapse slivers

def finish(geo, k=48, R=2.5, ghosts=(), ground=False, cull=True, extra=None, seed=0, dirt=0., verbose=False, chunk=40000):
    f = geo.flat(); V, T_, UV, M, W, P, SM, NN = (f[q] for q in ('v', 't', 'uv', 'm', 'w', 'p', 'sm', 'n')); X = V[T_]; fa = np.cross(X[:, 1] - X[:, 0], X[:, 2] - X[:, 0]); ar = np.linalg.norm(fa, axis=1); ok = ar > 1e-9
    T_, UV, M, W, P, SM, NN, X, fa, ar = (q[ok] for q in (T_, UV, M, W, P, SM, NN, X, fa, ar)); fn = fa / ar[:, None]
    OV, OT = [V], [T_]; nv = len(V)
    for G in ghosts: OV.append(V @ G[:3, :3].T + G[:3, 3]); OT.append(T_ + nv); nv += len(V)
    if extra is not None: e = extra.flat(); OV.append(e['v']); OT.append(e['t'] + nv); nv += len(e['v'])
    lo, hi = V[np.unique(T_)].min(0), V[np.unique(T_)].max(0)
    if ground: y = -.002; OV.append(np.array([(lo[0] - 20, y, lo[2] - 20), (hi[0] + 20, y, lo[2] - 20), (hi[0] + 20, y, hi[2] + 20), (lo[0] - 20, y, hi[2] + 20)])); OT.append(np.array([(0, 2, 1), (0, 3, 2)]) + nv)
    rays = Rays(np.concatenate(OV), np.concatenate(OT))
    alone = rays if not len(ghosts) else Rays(np.concatenate([OV[0]] + OV[1 + len(ghosts):]), np.concatenate([OT[0]] + [t - len(ghosts) * len(V) for t in OT[1 + len(ghosts):]])) # the piece without its neighbours: end faces stay, because a run has to stop somewhere
    if cull: # drop triangles buried inside other solids: every sample sees only back faces or a wall within 2 cm
        w = np.array([(1, 1, 1), (60, 1, 1), (1, 60, 1), (1, 1, 60), (30, 30, 1), (1, 30, 30), (30, 1, 30), (45, 14, 1), (14, 45, 1), (1, 45, 14), (1, 14, 45), (45, 1, 14), (14, 1, 45), (6, 1, 1), (1, 6, 1), (1, 1, 6)], float); w /= w.sum(1, keepdims=True); hidden = np.ones(len(T_), bool)
        for b in w:
            ii = np.nonzero(hidden)[0]
            for c in range(0, len(ii), chunk):
                j = ii[c:c + chunk]; o = np.einsum('ijk,j->ik', X[j], b) + fn[j] * .003; d = hemi(fn[j], 20, seed + 5); pid, t, _, _ = alone.cast(np.repeat(o, 20, 0), d.reshape(-1, 3)); hit = pid >= 0; back = np.zeros(len(pid), bool); back[hit] = np.einsum('ij,ij->i', alone.fn[pid[hit]], d.reshape(-1, 3)[hit]) > 0
                hidden[j] = ((hit & (back | (t < .012))).reshape(-1, 20).mean(1) > .93)
        hidden &= np.abs(SM - tk.KEEP) > 1e-3; q = ~hidden; T_, UV, M, W, P, SM, NN, X, fa, ar, fn = (a[q] for a in (T_, UV, M, W, P, SM, NN, X, fa, ar, fn))
        if verbose: print('  culled', int(hidden.sum()), 'buried of', len(hidden))
    nt = len(T_); co = X.reshape(-1, 3); cp = np.repeat(P, 3); wid = weld_ids(cp, co); order = np.argsort(wid, kind='stable'); cnt = np.bincount(wid); st = np.concatenate([[0], np.cumsum(cnt)[:-1]])
    e1 = np.stack([X[:, 1] - X[:, 0], X[:, 2] - X[:, 1], X[:, 0] - X[:, 2]], 1); e1 /= np.maximum(1e-12, np.linalg.norm(e1, axis=2, keepdims=True)); ang = np.arccos(np.clip(-(e1 * np.roll(e1, 1, 1)).sum(2), -1, 1)).reshape(-1); cen = np.repeat(X.mean(1), 3, 0)
    fi = np.repeat(np.arange(nt), 3); c = np.repeat(cnt[wid[order]], 1); reps = cnt[wid]; A = np.repeat(np.arange(3 * nt), reps); off = np.arange(len(A)) - np.repeat(np.concatenate([[0], np.cumsum(reps)[:-1]]), reps); B = order[st[wid[A]] + off]
    cs = np.cos(np.radians(SM)); k_ = (fn[fi[A]] * fn[fi[B]]).sum(1) >= np.minimum(cs[fi[A]], .9999) - 1e-6; A, B = A[k_], B[k_]; wgt = ar[fi[B]] * ang[B]; N = np.stack([np.bincount(A, wgt * fn[fi[B], q], 3 * nt) for q in range(3)], 1); sw = np.bincount(A, wgt, 3 * nt); C = np.stack([np.bincount(A, wgt * cen[B, q], 3 * nt) for q in range(3)], 1) / np.maximum(1e-20, sw)[:, None]
    bad = np.linalg.norm(N, axis=1) < 1e-12; N[bad] = fn[fi][bad]; N /= np.linalg.norm(N, axis=1, keepdims=True); own = NN.reshape(-1, 3); has = np.isfinite(own[:, 0]); N[has] = own[has]
    wr = W.reshape(-1).copy(); org = wr < 0
    if org.any(): dv = cen[B] - co[A]; dv /= np.maximum(1e-9, np.linalg.norm(dv, axis=1, keepdims=True)); cv = np.bincount(A, -(dv * N[A]).sum(1), 3 * nt) / np.maximum(1, np.bincount(A, minlength=3 * nt)); wr[org] = np.clip(cv[org] * 3.2 - .12, 0, 1)
    nq = np.round(N * 100).astype(np.int64); h = mix(wid, nq[:, 0], nq[:, 1], nq[:, 2]); uq, first, inv = np.unique(h, return_index=True, return_inverse=True)
    p0, n0, c0 = co[first], N[first], C[first]; d = c0 - p0; L = np.linalg.norm(d, axis=1, keepdims=True); o = p0 + d / np.maximum(1e-9, L) * np.minimum(L * .3, .09) + n0 * .004; ao = np.empty(len(o)); cav = np.empty(len(o))
    todo = np.arange(len(o)); L_ = L
    for step in (0, .5, .85): # a corner that lies inside another solid borrows light from nearer the middle of its face
        if step: o[todo] = p0[todo] + d[todo] * step + n0[todo] * .004
        bur = np.zeros(len(todo), bool)
        for c in range(0, len(todo), chunk):
            j = todo[c:c + chunk]; dd = hemi(n0[j], k, seed).reshape(-1, 3); pid, t, _, _ = rays.cast(np.repeat(o[j], k, 0), dd); hit = pid >= 0; bk = np.zeros(len(pid), bool); bk[hit] = np.einsum('ij,ij->i', rays.fn[pid[hit]], dd[hit]) > 0; t = np.where(hit, t, 1e9); occ = np.clip(1 - t / R, 0, 1) ** .7; ao[j] = 1 - occ.reshape(-1, k).mean(1); cav[j] = np.clip(1 - t / .16, 0, 1).reshape(-1, k).mean(1); bur[c:c + chunk] = bk.reshape(-1, k).mean(1) > .4
        todo = todo[bur]
        if not len(todo): break
    if len(ghosts): # end faces are baked as if exposed
        e_ = np.nonzero(((n0[:, 0] > .9) & (p0[:, 0] > hi[0] - .03)) | ((n0[:, 0] < -.9) & (p0[:, 0] < lo[0] + .03)) | ((n0[:, 2] > .9) & (p0[:, 2] > hi[2] - .03)) | ((n0[:, 2] < -.9) & (p0[:, 2] < lo[2] + .03)))[0]
        if len(e_): pid, t, _, _ = alone.cast(np.repeat(o[e_], k, 0), hemi(n0[e_], k, seed).reshape(-1, 3)); t = np.where(pid >= 0, t, 1e9); ao[e_] = 1 - (np.clip(1 - t / R, 0, 1) ** .7).reshape(-1, k).mean(1); cav[e_] = np.clip(1 - t / .16, 0, 1).reshape(-1, k).mean(1)
    ao = np.clip(ao * 1.04, 0, 1); ledge = np.clip(n0[:, 1], 0, 1) ** 2 * np.clip(1 - ao, 0, 1) * .9; low = np.clip(1 - (p0[:, 1] - 0) / .5, 0, 1) * dirt; cav = np.clip(cav * 1.7 + ledge + low * .5, 0, 1)
    col = np.stack([ao[inv], np.clip(wr, 0, 1), cav[inv], np.ones(len(inv))], 1); cm = np.repeat(M, 3); uv = UV.reshape(-1, 2); prims = []
    for m in np.unique(M):
        j = np.nonzero(cm == m)[0]; key = np.stack([inv[j], np.round(uv[j, 0] * 8192).astype(np.int64), np.round(uv[j, 1] * 8192).astype(np.int64), np.round(col[j, 1] * 20).astype(np.int64)], 1); hh = mix(*key.T)
        _, fi_, iv = np.unique(hh, return_index=True, return_inverse=True); g = j[fi_]; prims.append(dict(mat=tk.MATS[m], pos=co[g].astype(np.float32), nrm=N[g].astype(np.float32), uv=uv[g].astype(np.float32), col=col[g].astype(np.float32), idx=_solid(iv.reshape(-1, 3)).astype(np.uint32)))
    return prims

# ---- preview
ALB = {'M_granite_dark': (.20, .20, .21), 'M_schist_carved': (.17, .19, .18), 'M_sandstone_buff': (.56, .44, .30), 'M_sandstone_red': (.45, .24, .17), 'M_bronze_aged': (.30, .22, .12), 'M_brass': (.62, .46, .18), 'M_gold': (.85, .62, .2), 'M_copper': (.6, .3, .2), 'M_iron': (.13, .13, .14), 'M_wood_old': (.23, .15, .09), 'M_leather': (.2, .1, .06), 'M_terracotta': (.5, .24, .13), 'M_cloth_cotton': (.6, .55, .45), 'M_ghee_oil': (.5, .32, .05), 'M_soot_wick': (.05, .04, .04)}
for a, b in (('M_trim_granite', 'M_granite_dark'), ('M_trim_sandstone', 'M_sandstone_buff'), ('M_trim_red', 'M_sandstone_red'), ('M_trim_bronze', 'M_bronze_aged')): ALB[a] = ALB[b]
TRIMH = None
def trimh():
    """Stand-in trim-sheet height map so UV mapping can be judged before the sculpted sheet exists."""
    global TRIMH
    if TRIMH is None:
        import os; p = os.environ.get('TRIM_HEIGHT', '')
        if p and os.path.exists(p): from PIL import Image; im = Image.open(p); TRIMH = np.asarray(im.convert('F').resize((1024, 1024))).astype(float); TRIMH = (TRIMH - TRIMH.min()) / np.ptp(TRIMH); return TRIMH
        n = 1024; y, x = np.mgrid[0:n, 0:n] / n; r = np.floor(y * 8); fy = y * 8 % 1; h = np.zeros((n, n)); pt = lambda k: (x * k) % 1 - .5; ell = lambda a, b, ra, rb: np.sqrt(np.clip(1 - (a / ra) ** 2 - (b / rb) ** 2, 0, 1))
        h += (r == 0) * ell(pt(20), fy - .95, .5, .9) + (r == 1) * (ell(pt(6), fy - .45, .33, .28) + .7 * ell(pt(6) - .3, fy - .4, .12, .2) + .4 * ell(np.abs(pt(6)) - .2, fy - .8, .06, .2)) + (r == 2) * np.clip(1 - np.abs(fy - .5 - .28 * np.sin(x * 16 * pi)) * 7, 0, 1) + (r == 2) * .8 * ell(pt(16), fy - .5, .16, .12)
        h += (r == 3) * (ell(pt(5), fy - .45, .28, .35) + .5 * ell(np.abs(pt(5)) - .1, fy - .35, .05, .06)) + (r == 5) * (ell(pt(8), fy - .55, .25, .22) + .7 * ell(pt(8) - .22, fy - .25, .07, .14)); s4 = np.floor(fy * 4); f4 = fy * 4 % 1
        h += (r == 4) * ((s4 == 0) * ell(pt(64), f4 - .5, .45, .45) + (s4 == 1) * np.clip(1 - np.abs(pt(40)) * 2 - np.abs(f4 - .5) * 2, 0, 1) + (s4 == 2) * (.5 + .5 * np.sin((x * 64 + f4) * 2 * pi)) + (s4 == 3) * ell(pt(56), f4 - .9, .5, .8))
        f6 = (y * 8 - 6) / 2; tx = x * 4 % 1 - .5; ty = f6 - .5; k = np.floor(x * 4); rr = np.hypot(tx, ty); an = np.arctan2(ty, tx); b6 = r >= 6; h += b6 * ((k == 0) * (rr < .42) * (.5 + .5 * np.cos(an * 12) * (rr / .42)) * (rr > .1) + (k == 0) * (rr < .1) + (k == 1) * (np.maximum(np.abs(np.sin(tx * 6 * pi)), np.abs(np.sin(ty * 6 * pi))) < .85) + (k == 2) * ell((tx * 5) % 1 - .5, (ty * 5) % 1 - .5, .45, .45) + (k == 3) * ((np.abs(tx) > .32) * .8 + (np.abs(tx) < .25) * (ty > -.3) * .3))
        TRIMH = h
    return TRIMH

def preview(prims, path, cam, tgt, size=(900, 700), fov=35, sun=(.55, .62, .56), sunc=(2.3, 1.95, 1.5), sky=(.36, .46, .66), ground=True, show=None, noise=True, exposure=1.):
    from PIL import Image
    P, N, U, C, I, MM = [], [], [], [], [], []; nv = 0; names = []
    for p in prims:
        P.append(p['pos']); N.append(p['nrm']); U.append(p['uv']); C.append(p['col']); I.append(p['idx'].astype(np.int64) + nv); nv += len(p['pos']); (p['mat'] in names) or names.append(p['mat']); MM.append(np.full(len(p['idx']), names.index(p['mat'])))
    P, N, U, C, I, MM = (np.concatenate(q) for q in (P, N, U, C, I, MM)); lo = P.min(0)
    if ground: g = np.array([(-300, lo[1] - .001, -300), (300, lo[1] - .001, -300), (300, lo[1] - .001, 300), (-300, lo[1] - .001, 300)], np.float32); I = np.concatenate([I, np.array([(0, 2, 1), (0, 3, 2)]) + nv]); P = np.concatenate([P, g]); N = np.concatenate([N, np.tile([[0, 1, 0]], (4, 1))]); U = np.concatenate([U, g[:, [0, 2]]]); C = np.concatenate([C, np.tile([[1, 0, 0, 1]], (4, 1))]); names = names + ['_g']; MM = np.concatenate([MM, [len(names) - 1] * 2])
    rays = Rays(P, I); w, h = size; cam, tgt = np.array(cam, float), np.array(tgt, float); fw = tk.unit(tgt - cam); up0 = (0, 1, 0) if abs(fw[1]) < .99 else (0, 0, -1); rt = tk.unit(np.cross(fw, up0)); up = np.cross(rt, fw); tn = np.tan(np.radians(fov) / 2); acc = np.zeros((h, w, 3)); aa = 2
    for a in range(aa):
        yy, xx = np.mgrid[0:h, 0:w]; r = np.random.default_rng(a); px = (xx + r.random((h, w)) - w / 2) / (h / 2) * tn; py = -(yy + r.random((h, w)) - h / 2) / (h / 2) * tn; d = fw + px[..., None] * rt + py[..., None] * up; d /= np.linalg.norm(d, axis=2, keepdims=True); d = d.reshape(-1, 3); o = np.broadcast_to(cam, d.shape); pid, t, u, v = rays.cast(o, d); hit = np.nonzero(pid >= 0)[0]; out = np.array([.42, .55, .78]) * (.65 + .5 * np.clip(d[:, 1:2], -.2, 1)); f = pid[hit]; b = np.stack([1 - u[hit] - v[hit], u[hit], v[hit]], 1)[..., None]; tri = I[f]
        n = (N[tri] * b).sum(1); n /= np.maximum(1e-9, np.linalg.norm(n, axis=1, keepdims=True)); uv = (U[tri] * b).sum(1); c = (C[tri] * b).sum(1); m = MM[f]; p = o[hit] + d[hit] * t[hit][:, None]; gn = rays.fn[f]
        alb = np.array([ALB.get(q, (.26, .23, .19)) for q in names])[m]; istrim = np.array(['trim' in q for q in names])[m]; metal = np.array([q in ('M_bronze_aged', 'M_brass', 'M_gold', 'M_copper', 'M_iron', 'M_trim_bronze') for q in names])[m]
        if istrim.any(): # bump from the trim height, tangent frame from uv derivatives
            H = trimh(); hn = H.shape[0]; e1, e2 = P[tri[:, 1]] - P[tri[:, 0]], P[tri[:, 2]] - P[tri[:, 0]]; d1, d2 = U[tri[:, 1]] - U[tri[:, 0]], U[tri[:, 2]] - U[tri[:, 0]]; det = d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]; det = np.where(np.abs(det) < 1e-12, 1e-12, det); tu = (e1 * d2[:, 1:2] - e2 * d1[:, 1:2]) / det[:, None]; tv = (e2 * d1[:, 0:1] - e1 * d2[:, 0:1]) / det[:, None]
            smp = lambda q: H[np.clip(((1 - q[:, 1]) * hn).astype(int), 0, hn - 1), (q[:, 0] % 1 * hn).astype(int) % hn]; s = 1.5 / hn; h0 = smp(uv); lu, lv = np.linalg.norm(tu, axis=1), np.linalg.norm(tv, axis=1); amp = .045 * lv / 4 * 1.; gu = (smp(uv + (s, 0)) - h0) / s * amp / np.maximum(lu, 1e-6); gv = (smp(uv + (0, s)) - h0) / s * amp / np.maximum(lv, 1e-6); gu, gv = np.clip(gu, -1.5, 1.5), np.clip(gv, -1.5, 1.5); nb = n - gu[:, None] * tu / np.maximum(lu, 1e-6)[:, None] - gv[:, None] * tv / np.maximum(lv, 1e-6)[:, None]; nb /= np.linalg.norm(nb, axis=1, keepdims=True); n = np.where(istrim[:, None], nb, n); alb = np.where(istrim[:, None], alb * (.65 + .45 * h0[:, None]), alb)
        if show == 'uv': q = ((np.floor(uv[:, 0] * 8) + np.floor(uv[:, 1] * 8)) % 2)[:, None]; alb = .25 + .5 * q * np.ones(3)
        if show == 'ao': out[hit] = c[:, :1] * np.ones(3)
        elif show == 'wear': out[hit] = np.stack([c[:, 1], c[:, 0] * .5, c[:, 2]], 1)
        else:
            alb = alb * (1 + .55 * c[:, 1:2]) * (1 - .45 * c[:, 2:3]); sd = tk.unit(sun); pp = p + gn * np.sign((gn * -d[hit]).sum(1, keepdims=True)) * .004; ndl = np.clip(n @ sd, 0, 1); sh = np.ones(len(p)); q = ndl > 0; pid2, _, _, _ = rays.cast(pp[q], np.broadcast_to(sd, (q.sum(), 3))); sh[q] = pid2 < 0; hv = tk.unit(sd) - d[hit]; hv /= np.linalg.norm(hv, axis=1, keepdims=True); sp = np.clip((n * hv).sum(1), 0, 1) ** 40 * np.where(metal, 1.6, .12)
            amb = (np.array(sky) * (.5 + .5 * n[:, 1:2]) + np.array([.35, .28, .2]) * (.5 - .5 * n[:, 1:2])) * c[:, :1]; dcol = np.array(sunc) * (ndl * sh)[:, None]; out[hit] = alb * (dcol + amb) + (sp * sh * (ndl > 0))[:, None] * np.array(sunc) * np.where(metal[:, None], alb, 1.); bf = (gn * d[hit]).sum(1) > 0; out[hit[bf]] = (1, 0, 1) if show != 'nobf' else out[hit[bf]]
        acc += out.reshape(h, w, 3)
    x = acc / aa * exposure if show not in ('ao', 'wear') else acc / aa; x = x * (2.51 * x + .03) / (x * (2.43 * x + .59) + .14) if show not in ('ao', 'wear') else x; Image.fromarray((np.clip(x, 0, 1) ** (1 / 2.2 if show not in ('ao', 'wear') else 1) * 255).astype(np.uint8)).save(path)
