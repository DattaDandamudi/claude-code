"""python far.py <husk|brute|spitter> : the body seen from across the river. All parts simplified once more without regard to their seams, charted afresh into one small sheet, and every texel gathered from the painted LOD0 around it.
Writes final/<n>.far.npz and final/<n>_far_{col,nrm,arm,emi}.png; pack.py uses them for LOD2."""
import sys, importlib; from make import *; from make import _raster
def weld(V, Fa): u, inv = np.unique(np.round(V / 2e-5).astype(np.int64), axis=0, return_inverse=True); inv = inv.reshape(-1); Q = np.zeros((len(u), 3)); Q[inv] = V; G = inv[Fa]; return Q, G[(G[:, 0] != G[:, 1]) & (G[:, 1] != G[:, 2]) & (G[:, 0] != G[:, 2])]
def far(n, size=512, ss_=2):
    import fast_simplification as fs, xatlas, paint as pt; from PIL import Image; from scipy.spatial import cKDTree; from scipy.ndimage import distance_transform_edt
    m = importlib.import_module(n); A = np.load(f'{OUT}/{n}.atlas.npz'); J = []; t0 = time.time()
    for i in range(int(A['n'])):
        p, kind = str(A[f'part{i}']), int(A[f'kind{i}']); c = m.PARTS[p]; V, Fa, UV = A[f'V{i}'].astype(float), A[f'I{i}_0'].astype(np.int64), A[f'UV{i}'].astype(float); tri = (c['ctris'][kind] if 0 <= kind < 100 else c['tris'])[2]
        if kind < 0:
            Fa = Fa[solid(V, Fa, m.PARTS[p].get('least', 16))]
            Q, G = weld(V, Fa); V1, F1 = fs.simplify(Q.astype(np.float32), G.astype(np.int32), target_count=int(tri), agg=5); a = np.linalg.norm(np.cross(V1[F1[:, 1]] - V1[F1[:, 0]], V1[F1[:, 2]] - V1[F1[:, 0]]), axis=1); F1 = F1[a > 1e-9]; V1 = V1.astype(float); d = m.density(p, V1[F1].mean(1), np.zeros(len(F1))) * c.get('den', 1.); d = np.clip(d ** .6, .7, 1.5); W, U, I, k = chart(V1, F1, np.round(d, 1)); J.append(dict(V=V1[W], N=vnormals(V1, F1)[W], U=U, F=I, st=np.zeros((len(W), 2)), i=i, p=p, kind=kind, src=None))
        else: I = A[f'I{i}_2'].astype(np.int64); u, inv = np.unique(I, return_inverse=True); k = float(A['T']); J.append(dict(V=V[u], N=A[f'N{i}'][u].astype(float), U=(UV[u] * 2048 / k).astype(np.float32), F=inv.reshape(-1, 3), st=A[f'st{i}'][u], i=i, p=p, kind=kind, src=u))
    S_ = size * ss_; T = 2000.
    while True:
        X = xatlas.Atlas(); [X.add_uv_mesh(q['U'].astype(np.float32), q['F'].astype(np.uint32)) for q in J]; po = xatlas.PackOptions(); po.resolution = S_; po.padding = 4; po.texels_per_unit = T; po.bilinear = True; po.create_image = False; X.generate(pack_options=po)
        if X.atlas_count == 1 and max(X.width, X.height) <= S_: break
        T *= .95
    z = np.load(f'{OUT}/{n}.tex.npz'); src = {k: np.asarray(Image.open(f'{OUT}/{n}_{k}.png')).astype(F) / 255 for k in ('col', 'arm', 'emi')}; lin = lambda c: np.where(c < .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4); Gn = np.load(f'{OUT}/{n}.gn.npy').astype(F); own, Pt0, yy0, xx0 = z['own'], z['Pt'], z['yy'].astype(int), z['xx'].astype(int)
    V, N, UV, Fa, fo, k, O = [], [], [], [], [], 0, {}
    for a, q in enumerate(J):
        vm, idx, uv = X[a]; q['U1'] = (uv * [X.width, X.height] / S_).astype(float); q['V1'], q['N1'], q['st1'] = q['V'][vm], q['N'][vm], q['st'][vm]; q['F1'] = idx.astype(np.int64); q['vm'] = vm; V.append(q['V1']); N.append(q['N1']); UV.append(q['U1']); Fa.append(q['F1'] + k); fo.append(np.full(len(idx), a)); k += len(vm)
    V, N, UV, Fa, fo = (np.concatenate(x) for x in (V, N, UV, Fa, fo)); tid = np.full((S_, S_), -1, np.int32); bar = np.zeros((S_, S_, 2), F); _raster(UV, Fa, S_, tid, bar); yy, xx = np.where(tid >= 0); f = tid[yy, xx]; b = bar[yy, xx]; w = np.column_stack([b, 1 - b.sum(1)])[:, :, None]; Pt = (V[Fa[f]] * w).sum(1); Nm = (N[Fa[f]] * w).sum(1); Nm /= np.linalg.norm(Nm, axis=1, keepdims=True) + 1e-9; M = len(f); col, arm, emi, G = (np.zeros((M, 3), F) for _ in range(4))
    for a, q in enumerate(J):
        j = np.where(fo[f] == a)[0]; s = np.where(own == q['i'])[0]; tr = cKDTree(Pt0[s]); d, nn = tr.query(Pt[j], k=14, workers=3); g = s[nn]; gn = Gn[g]; w_ = np.clip((gn * Nm[j][:, None]).sum(2) * .7 + .5, .02, 1); w_ /= w_.sum(1, keepdims=True); w_ = w_[..., None]; y, x = yy0[g], xx0[g]; col[j] = (lin(src['col'][y, x]) * w_).sum(1); arm[j] = (src['arm'][y, x] * w_).sum(1); emi[j] = (lin(src['emi'][y, x]) * w_).sum(1); v = (gn * w_).sum(1); G[j] = v / (np.linalg.norm(v, axis=1, keepdims=True) + 1e-9)
    nr = tangent(dict(V=V, UV=UV, Fa=Fa, f=f, Nm=Nm.astype(F)), G); hit = np.zeros((S_, S_), bool); hit[yy, xx] = True; ii = distance_transform_edt(~hit, return_distances=False, return_indices=True); s = lambda c: np.where(c < .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-6) ** (1 / 2.4) - .055)
    for k, Z in (('col', col), ('nrm', nr), ('arm', arm), ('emi', emi)):
        M_ = np.zeros((S_, S_, 3), F); M_[yy, xx] = Z; M_ = M_[ii[0], ii[1]]; M_ = M_.reshape(size, ss_, size, ss_, 3).mean((1, 3))
        if k == 'nrm': M_ = M_ / (np.linalg.norm(M_, axis=2, keepdims=True) + 1e-9) * .5 + .5
        Image.fromarray((np.clip(s(M_) if k in ('col', 'emi') else M_, 0, 1) * 255 + .5).astype(np.uint8)).save(f'{OUT}/{n}_far_{k}.png')
    np.savez(f'{OUT}/{n}.far.npz', n=len(J), **{f'{k}{a}': q[j] for a, q in enumerate(J) for k, j in (('V', 'V1'), ('N', 'N1'), ('UV', 'U1'), ('I', 'F1'), ('st', 'st1'), ('part', 'p'), ('kind', 'kind'))}); log(n, 'far', [(q['p'], len(q['F1'])) for q in J], sum(len(q['F1']) * (2 if 0 <= q['kind'] < 100 else 1) for q in J), 'texels/m', round(T / ss_), round(time.time() - t0), 's')
if __name__ == '__main__': far(sys.argv[1])
