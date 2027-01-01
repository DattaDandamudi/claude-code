"""Parts -> instances on bones. assemble(boss) -> list of dict(part, V, N, UV, I, L1, bone | W, flip) in the T pose, plus the simple emissive and trim pieces (EXTRA)."""
from make import *
import rig as _rig
MIR = np.diag([-1., 1., 1.])
def rig_of(b): return _rig.Rig(b, src(b).BONES(_rig.Rig(b)))
def coarse(b, q, r=.30):
    import hashlib; h = hashlib.md5(q['V'].astype('f4').tobytes() + q['I'].tobytes()).hexdigest()[:10]; p = f"{OUT}/{b}_x_{q['part']}_{h}"
    if not os.path.exists(p + '.l0.bin'):
        for k, x in (('v', q['V'].astype('f4')), ('n', q['N'].astype('f4')), ('t', q['UV'].astype('f4')), ('i', q['I'].astype('u4'))): np.ascontiguousarray(x).tofile(f'{p}.{k}.bin')
        r = subprocess.run(['node', f'{HERE}/lods.mjs', p, str(r)], capture_output=True, text=True, env={**os.environ, 'BOSS_NODE': NODE}); assert r.returncode == 0, r.stderr[-600:]
    return np.fromfile(p + '.l0.bin', 'u4').reshape(-1, 3).astype(np.int64)
def assemble(b, mesh_only=False, lod=0):
    """lod 1: the far mesh of every part (its own atlas, key 'body1') and thinned extras"""
    m = src(b); R = rig_of(b); out = []; L = str(lod or '')
    for n, (fn, h, tr, den, bone, mir) in m.PARTS.items():
        p = f'{OUT}/{b}_{n}.' + ('mesh' if mesh_only else 'uv') + L + '.npz'
        if not os.path.exists(p): log('missing', p); continue
        z = np.load(p); V = z['V'].astype(float); Fa = z['F'].astype(np.int64); N = vnormals(V, Fa) if mesh_only else z['N'].astype(float); UV = None if mesh_only else z['UV']
        if n in getattr(m, 'STOUT', {}): sc, pv = m.STOUT[n]; sc = np.array(sc); pv = m.j[pv]; V = (V - pv) * sc + pv; N = N / sc; N /= np.maximum(1e-9, np.linalg.norm(N, axis=1, keepdims=True))
        for bn, Ro, t, s in (m.INST(n, R) if bone is None else [(bone, np.eye(3), np.zeros(3), 1.)]):
            for side in ((1, -1) if mir else (1,)):
                v = V * np.asarray(s) @ np.asarray(Ro).T + t; nn = (N / np.asarray(s)) @ np.asarray(Ro).T; nn /= np.maximum(1e-9, np.linalg.norm(nn, axis=1, keepdims=True)); I = Fa
                if side < 0: v = v @ MIR; nn = nn @ MIR; I = Fa[:, ::-1]; bn = bn if callable(bn) else bn.replace('.L', '.R').replace('_l', '_r')
                o = dict(part=n, mat='body' + L, V=v, N=nn, UV=UV, I=I)
                if callable(bn): o['W'] = bn(n, v, side, R)
                else: o['bone'] = bn
                out.append(o)
    if hasattr(m, 'EXTRA'):
        for q in m.EXTRA(R): q['I'] = coarse(b, q) if lod and len(q['I']) > 500 else q['I']; out.append(q)
    return R, out
def poses(b, names):
    """{name: (joint matrices J x 4 x 4, weapon 4x4 | None, shield)}. 'clip:Walk_Loop@0.4' samples the library, anything else is a pose of the boss code."""
    import json, subprocess
    R = rig_of(b); out = {}; own = [n for n in names if not n.startswith('clip:') and n != 'T']; M4 = lambda a: np.vstack([np.reshape(a, (3, 4)), [0, 0, 0, 1]])
    if own:
        L = [R.local(i) for i in range(len(R.names))]; p = f'{OUT}/{b}.rig.json'; json.dump(dict(names=R.names, par=[int(x) for x in R.par], t=[list(map(float, t)) for t, q in L], q=[list(map(float, q)) for t, q in L]), open(p, 'w')); r = subprocess.run(['node', f'{HERE}/pose.mjs', b, p, p + '.pose', *own], capture_output=True, text=True); assert r.returncode == 0, r.stderr[-900:]; J_ = json.load(open(p + '.pose'))
        for n in own:
            if n in J_: q = J_[n]; out[n] = (np.array([M4(m) for m in q['m']]), M4(q['weapon']) if q.get('weapon') else None, M4(q['shield']) if q.get('shield') else None)
            else: log(r.stdout)
    for n in names:
        if n == 'T': out[n] = (np.array([np.eye(4)] * len(R.names)), None, None)
        elif n.startswith('clip:'): c, t = n[5:].split('@'); out[n] = (R.clipM(c, float(t))[0], None, None)
    return R, out
def hang(R, M, k=.85):
    """stills only: cloak chains settle as the game's springs would let them, near the modelled drape whatever the spine does"""
    M = M.copy(); P = [R.pos(n) for n in R.names]
    for i0, n in enumerate(R.names):
        if not (n.startswith('cloak_') and n.endswith('_01')): continue
        A = M[R.par[i0]]; f = A[:3, :3] @ [0, 0, 1.]; a = np.arctan2(f[0], f[2]); c, s = np.cos(a), np.sin(a); Y = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]]); prev = A; d = None
        for q in range(5):
            i = R.ix[n[:-1] + str(q + 1)]; d = P[R.ix[n[:-1] + str(q + 2)]] - P[i] if q < 4 else d; u = Y @ d; w = u * k + A[:3, :3] @ d * (1 - k); u = u / np.linalg.norm(u); w = w / np.linalg.norm(w); x = np.cross(u, w); K = np.array([[0, -x[2], x[1]], [x[2], 0, -x[0]], [-x[1], x[0], 0]]); Q = (np.eye(3) + K + K @ K / (1 + u @ w)) @ Y; m = np.eye(4); m[:3, :3] = Q; m[:3, 3] = prev[:3, :3] @ P[i] + prev[:3, 3] - Q @ P[i]; M[i] = m; prev = m
    return M
def posed(b, name, mesh_only=False, lod=0, R=None, parts=None, pose=None):
    """-> list of (key, V, I, N, UV) in the pose"""
    if parts is None: R, parts = assemble(b, mesh_only, lod)
    if pose is None: pose = poses(b, [name])[1][name]
    M, W, S = pose; M = hang(R, M) if name != 'T' else M; out = []
    for q in parts:
        V, N = q['V'], q['N']
        if q.get('W') is not None: A = np.einsum('vj,jab->vab', q['W'], M[:, :3, :]); V = np.einsum('vab,vb->va', A[:, :, :3], V) + A[:, :, 3]; N = np.einsum('vab,vb->va', A[:, :, :3], N)
        else:
            bn = q['bone']; m = M[R.ix[bn]] if bn in R.ix else W if bn == 'weapon' else S
            if bn in ('weapon', 'shield') and m is None:
                h = R.pos('DEF-hand.R' if bn == 'weapon' else 'DEF-forearm.L'); m0 = np.eye(4); m0[:3, 3] = h + ([-.287, 0, 0] if bn == 'weapon' else [.45, 0, .30]); m = M[R.ix['DEF-hand.R' if bn == 'weapon' else 'DEF-forearm.L']] @ m0
            V = V @ m[:3, :3].T + m[:3, 3]; N = N @ m[:3, :3].T
        out.append(dict(key=q.get('mat', 'body'), part=q['part'], V=V, N=N, I=q['I'], UV=q.get('UV')))
    return out
def dump(b, name, path, **kw):
    P = posed(b, name, **kw); by = {}
    for q in P: by.setdefault(q['key'], []).append(q)
    o = {}
    for k, L in by.items():
        c = np.cumsum([0] + [len(q['V']) for q in L]); o[k + '|V'] = np.concatenate([q['V'] for q in L]).astype('f4'); o[k + '|N'] = np.concatenate([q['N'] for q in L]).astype('f4'); o[k + '|I'] = np.concatenate([q['I'] + a for q, a in zip(L, c)]).astype('i4')
        if L[0]['UV'] is not None: o[k + '|UV'] = np.concatenate([q['UV'] for q in L]).astype('f4')
    np.savez(path, **o)
if __name__ == '__main__':
    b = sys.argv[1]; mo = 'mesh' in sys.argv; lod = int('lod1' in sys.argv); R, P = assemble(b, mo, lod); names = [a for a in sys.argv[2:] if a not in ('mesh', 'lod1')]; _, Q = poses(b, names); log('tris', sum(len(q['I']) for q in P))
    for n in names:
        if n in Q: dump(b, n, f"{OUT}/{b}.{n.replace(':', '_').replace('@', '_')}{'.lod1' if lod else ''}.npz", mesh_only=mo, R=R, parts=P, pose=Q[n])
