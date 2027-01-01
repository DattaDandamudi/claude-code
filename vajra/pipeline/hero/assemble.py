"""Step 6. Brings skin, costume, cloth and hair together: culls what nobody can see, thins the simulated grids to game density, writes skin weights and the bones of everything that swings. -> S/asm.pkl"""
import sys, pickle; from geo import *; from scipy.spatial import cKDTree; import scipy.sparse as sp
B = Body(); rig = B.rig; cos = pickle.load(open(S + '/costume.pkl', 'rb')); hair, braid_bones = pickle.load(open(S + '/hair.pkl', 'rb')); dr = np.load(S + '/drape.npz'); nB = len(rig.names); rng = np.random.default_rng(5)
MORPHS = ['blink', 'brow_down', 'jaw_open', 'mouth_smile', 'mouth_frown']
def T3(p): return tris(p.F)[0]
def lap(V, T, extra=()): # welded adjacency
    _, inv = np.unique(np.round(V * 2e4).astype('i8'), axis=0, return_inverse=True); inv = inv.ravel(); i = inv[T[:, [0, 1, 2, 1, 2, 0]].ravel()]; j = inv[T[:, [1, 2, 0, 0, 1, 2]].ravel()]; n = inv.max() + 1; A = sp.coo_matrix((np.ones(len(i)), (i, j)), (n, n)).tocsr(); A.data[:] = 1; return sp.diags(1 / np.maximum(1, np.asarray(A.sum(1)).ravel())) @ A, inv
def smoothW(V, T, W, it, lam=.6, keep=None):
    A, inv = lap(V, T); n = A.shape[0]; c = np.bincount(inv, minlength=n); X = np.zeros((n, W.shape[1])); np.add.at(X, inv, W); X /= c[:, None]; X0 = X.copy()
    k = None if keep is None else np.bincount(inv, keep, n)[:, None] / c[:, None]
    for _ in range(it): X = X + (A @ X - X) * lam; X = X if k is None else X * (1 - k) + X0 * k
    return X[inv]
def grid_part(name, mat, G, paint, uv, step, closed=False, close_uv=None):
    """low-res copy of a simulated sheet; remembers its place in the full sheet so normals can be baked from it"""
    m, n = G.shape[:2]; r = np.unique(np.r_[np.arange(0, m, step[0]), m - 1]); G2 = np.concatenate([G, G[:, :1]], 1) if closed else G; n2 = G2.shape[1]; c = np.unique(np.r_[np.arange(0, n2, step[1]), n2 - 1]); P = G2[np.ix_(r, c)]; U = uv[np.ix_(r, c)]; RC = np.stack(np.broadcast_arrays(r[:, None], c[None]), -1).reshape(-1, 2).astype('f8')
    p = Part(name, mat, P.reshape(-1, 3), gridF(len(r), len(c)), U.reshape(-1, 2), paint, two=True); p.meta.update(hi=G2, rc=RC, shape=(len(r), len(c))); return p
def uvgrid(m, n, w, l): return np.stack(np.broadcast_arrays(np.linspace(0, w, n)[None], np.linspace(0, l, m)[:, None]), -1)
def chainW(t, sb, idx): # smooth weights along a chain; t vertex parameter, sb joint parameters
    c = (np.asarray(sb)[:-1] + np.asarray(sb)[1:]) / 2; k = len(c); x = np.interp(t, c, np.arange(k)); i = np.minimum(x.astype(int), k - 2); f = sstep(0, 1, x - i); W = np.zeros((len(t), NJ())); a = np.arange(len(t)); W[a, np.asarray(idx)[i]] += 1 - f; W[a, np.asarray(idx)[i + 1]] += f; return W
NJ = lambda: len(rig.names)
def grow(W): return np.pad(W, ((0, 0), (0, NJ() - W.shape[1])))
def chain(name, parent, pts): # bones along points
    par = parent; idx = []
    for i in range(len(pts) - 1): y = nz(pts[i + 1] - pts[i]); o = nz(np.array([pts[i][0], pts[i][1] + .045, 0]) + 1e-6); z = nz(o - y * (o @ y)); nm = f'{name}{i + 1:02d}'; idx.append(rig.add(nm, par, pts[i], np.stack([np.cross(y, z), y, z], 1))); par = nm
    return idx
def drop(ps): return [p for p in ps if p is not None]
# ------------------------------------------------ simulated cloth at game density
wl, ll = dr['leg_info']; out = []
for s in 'LR':
    G = dr['leg_' + s]; G = G if s == 'L' else G[:, ::-1]; m, n = G.shape[:2]; out.append(grid_part('leg_' + s, 'cloth', G, 'antariya', uvgrid(m, n, wl, ll), (2, 2)))
sheets = {'front': (.46, .50, (2, 2)), 'back': (.40, .42, (2, 2)), 'side_L': (.40, .33, (2, 2)), 'side_R': (.38, .28, (2, 2))}
for k, (w, l, st) in sheets.items(): G = dr[k][:, ::-1] if False else dr[k]; m, n = G.shape[:2]; out.append(grid_part(k, 'cloth', G, 'panel', uvgrid(m, n, w, l), st))
G = dr['cowl']; m, n = G.shape[:2]; out.append(grid_part('cowl', 'scarf', G, 'scarf', uvgrid(m, n + 1, .90, .30), (2, 3), closed=True))
for k, w, l in (('tail_a', .200, .86), ('tail_b', .185, .68)): G = dr[k]; m, n = G.shape[:2]; out.append(grid_part(k, 'scarf', G, 'scarf_tail', uvgrid(m, n, w, l), (2, 2)))
cl = {p.name: p for p in out}
for p in out: # wind every sheet so its outside faces away from the body
    t = T3(p); n_ = vnormals(p.V, t); c = p.V.mean(0) * [1, 1, 0] if p.name.startswith('leg') else np.array([0, -.045, 0]); c = np.array([.11 * np.sign(p.V[:, 0].mean()), -.03, 0]) if p.name.startswith('leg') else c
    if p.name == 'cowl': v = p.V - [0, -.015, 1.40]; sg = (n_ * v).sum(1).mean()
    else: sg = ((p.V - c) * [1, 1, 0] * n_).sum(1).mean()
    if sg < 0: p.F = p.F[:, ::-1]
# ------------------------------------------------ bones that swing
H, SP = rig.ix['DEF-hips'], rig.ix['DEF-spine.003']; info = {}
for k, nm, nb in (('front', 'skirt_front_', 3), ('back', 'skirt_back_', 3), ('side_L', 'skirt_side_L_', 3), ('side_R', 'skirt_side_R_', 3), ('tail_a', 'scarf_a_', 8), ('tail_b', 'scarf_b_', 8)):
    G = dr[k]; ctr = G.mean(1); ctr = np.stack([np.convolve(np.pad(ctr[:, j], 4, 'edge'), np.ones(9) / 9, 'valid') for j in range(3)], 1); m = len(G); sb = np.linspace(.02, 1, nb + 1); pts = np.stack([np.interp(sb * (m - 1), np.arange(m), ctr[:, j]) for j in range(3)], 1); info[k] = (sb, chain(nm, 'DEF-hips' if 'skirt' in nm else 'DEF-spine.003', pts), m)
bidx = []
for nm, par, P, R in braid_bones: bidx.append(rig.add(nm, par, P, R))
# sockets: the grip axis of the library's own sword fist, so a weapon parented with no transform sits in the hand
M = rig.clipM('Sword_Idle', .2); pos = {n: (M[i] @ np.r_[rig.restP[i], 1])[:3] for i, n in enumerate(rig.names)}
def local(h, P, R): i = rig.ix[h]; A = M[i][:3, :3] @ rig.restR[i]; o = pos[h]; return A.T @ (P - o), A.T @ R
def socket(name, h, lp, lR): i = rig.ix[h]; Rw = rig.D[i] @ rig.restR[i]; rig.add(name, h, rig.poseP[i] + Rw @ lp, Rw @ lR)
for s in 'RL':
    q = lambda n: pos[f'DEF-{n}.{s}']; ax = nz(nz(q('f_index.02') - q('f_pinky.02')) + nz(q('f_index.01') - q('f_pinky.01'))); g = (q('f_middle.01') * .5 + q('f_ring.01') * .5) * .30 + (q('f_middle.02') + q('f_ring.02')) * .5 * .25 + (q('f_middle.03') + q('f_ring.03')) * .5 * .45; kn = nz((q('f_middle.01') - q('hand')) - ax * ((q('f_middle.01') - q('hand')) @ ax)); pal = np.cross(ax, kn); R = np.stack([np.cross(ax, kn), ax, kn], 1); socket('socket_hand_' + s, 'DEF-hand.' + s, *local('DEF-hand.' + s, g, R)); print('grip', s, 'from knuckle mm', np.round(np.linalg.norm(g - q('f_middle.01')) * 1000, 1), 'axis world', np.round(ax, 2))
def body_socket(name, h, P, y, zz): y = nz(np.array(y, 'f8')); z = nz(np.array(zz, 'f8')); z = nz(z - y * (y @ z)); rig.add(name, h, np.array(P, 'f8'), np.stack([np.cross(y, z), y, z], 1))
body_socket('socket_back', 'DEF-spine.003', (-.01, .145, 1.235), (-.62, .04, .78), (0, 1, .05)); body_socket('socket_hip', 'DEF-hips', (.212, .035, .930), (-.05, -.50, .86), (1, 0, 0))
# ------------------------------------------------ cloth weights
BW = B.W; legs = [rig.ix[n] for n in ('DEF-hips', 'DEF-thigh.L', 'DEF-thigh.R', 'DEF-shin.L', 'DEF-shin.R')]; isleg = BW[:, legs].sum(1) > .5
def near_side(P, sg): # skin weights of one leg only
    k = (B.v[B.T][:, :, 0] * sg > -.004).all(1) & isleg[B.T].all(1); sc = Scene(B.v, B.T[k]); Q, t, uv, d = sc.near(P); return sc.bary(t, uv, BW)
W = {s: near_side(cl['leg_' + s].V, 1 if s == 'L' else -1) for s in 'LR'}; pl, pr = cl['leg_L'], cl['leg_R']; V2 = np.concatenate([pl.V, pr.V]); T2 = np.concatenate([T3(pl), T3(pr) + len(pl.V)]); W2 = np.concatenate([W['L'], W['R']]); keep = np.zeros((W2.shape[1])); ll_ = np.array(legs); W3 = np.zeros_like(W2); W3[:, ll_] = W2[:, ll_]; W3 /= W3.sum(1)[:, None]; r = np.concatenate([pl.meta['rc'][:, 0], pr.meta['rc'][:, 0]]); k = np.maximum(sstep(70, 83, r) * .97, 1 - sstep(0, 4, r)) * .9; W3 = smoothW(V2, T2, W3, 26, .6, k); pl.W, pr.W = grow(W3[:len(pl.V)]), grow(W3[len(pl.V):]); legT = cKDTree(V2); legW = grow(W3)
for k in ('front', 'back', 'side_L', 'side_R'):
    p = cl[k]; sb, idx, m = info[k]; t = p.meta['rc'][:, 0] / (m - 1); d, i = legT.query(p.V, 6); w = 1 / (d + .01); U = (legW[i] * w[..., None]).sum(1) / w.sum(1)[:, None]; U = smoothW(p.V, T3(p), U, 14); hp = np.zeros(NJ()); hp[H] = 1; top = 1 - sstep(.0, .10, t); U = U * (1 - top[:, None]) + hp * top[:, None]; b = ({'front': .62, 'back': .60}.get(k, .42) * sstep(.02, .45, t))[:, None]; p.W = U * (1 - b) + chainW(t, sb, idx) * b
p = cl['cowl']; U = B.weights(p.V); arm = [i for i, n in enumerate(rig.names[:nB]) if any(q in n for q in ('upper_arm', 'forearm', 'hand'))]; sp3 = U[:, arm].sum(1); U[:, arm] *= .35; U = U / U.sum(1)[:, None]; p.W = grow(smoothW(p.V, T3(p), U, 40)); cw = cKDTree(p.V)
for k in ('tail_a', 'tail_b'): p = cl[k]; sb, idx, m = info[k]; t = p.meta['rc'][:, 0] / (m - 1); base = np.zeros(NJ()); base[SP] = 1; b = sstep(0, .07, t)[:, None]; p.W = base * (1 - b) + chainW(t, sb, idx) * b
# ------------------------------------------------ tassels at the scarf ends
def tassels(k, n):
    p = cl[k]; G = dr[k]; e = G[-1]; u = np.linspace(.03, .97, n) * (G.shape[1] - 1); ps = []
    for x in u:
        c = np.array([np.interp(x, np.arange(G.shape[1]), e[:, j]) for j in range(3)]); dn = nz(np.array([np.interp(x, np.arange(G.shape[1]), (G[-1] - G[-5])[:, j]) for j in range(3)])); dn = nz(dn + rng.normal(0, .10, 3) + [0, 0, -.4]); L_ = rng.uniform(.030, .042); pr = [(.0010, .004), (.0030, .0005), (.0018, -.004), (.0034, -.010), (.0040, -L_ * .7), (.0030, -L_)][::-1]; q = from_grid('tassel', 'scarf', lathe(pr, 6), 'tassel', closed=True); q.V = q.V @ frame(-dn, (0, 1, .1)).T + c; q.chart[:] = 0; ps.append(q)
    V = np.concatenate([q.V for q in ps]); F = np.concatenate([q.F + i * len(ps[0].V) for i, q in enumerate(ps)]); q = Part('tassels_' + k, 'scarf', V, F, np.concatenate([q.UV for q in ps]), 'tassel'); W = np.zeros((len(V), NJ())); W[:, info[k][1][-1]] = 1; q.W = W; return q
out += [tassels('tail_a', 11), tassels('tail_b', 10)]
# ------------------------------------------------ hair and costume weights
for p in hair:
    if 'chain' in p.meta: _, t, sb, _, _ = p.meta['chain']; hd = np.zeros(NJ()); hd[rig.ix['DEF-head']] = 1; b = sstep(.01, .07, t)[:, None]; p.W = hd * (1 - b) + chainW(t, sb, bidx) * b
    else: p.W = grow(p.W)
for p in cos: p.W = grow(p.W)
# ------------------------------------------------ every shell must face outwards
def orient(p):
    t = T3(p); n = vnormals(p.V, t); Q = B.sc.near(p.V)[0]; m = (nz(p.V - Q) * n).sum(1).mean(); c = p.V - p.V.mean(0); vol = np.einsum('ij,ij->', c[t[:, 0]], np.cross(c[t[:, 1]], c[t[:, 2]])); tube = p.paint in ('rope', 'tassel') or p.name.startswith(('cuirass_rim', 'anklet2', 'bells', 'braid', 'tuft', 'tassels'))
    if (vol if tube else m) < 0: p.F = p.F[:, ::-1]; print('turned', p.name, round(m, 2))
[orient(p) for p in cos + hair + out if p.name not in ('hair_cards', 'hair_cap', 'braid_cards') and 'hi' not in p.meta]
# ------------------------------------------------ what hides what
def vis(V, N, T, sc, dist=.09, rings=2, spp=32): # vertices that can see past the given layer, grown outwards
    r_ = np.random.default_rng(1); esc = np.zeros(len(V)); h = np.where(np.abs(N[:, 2:]) < .9, [[0, 0, 1.]], [[1., 0, 0]]); tx = nz(np.cross(h, N)); ty_ = np.cross(N, tx)
    for _ in range(spp): a, q = r_.uniform(0, 2 * np.pi, (len(V), 1)), np.sqrt(r_.uniform(0, .9, (len(V), 1))); dd = tx * np.cos(a) * q + ty_ * np.sin(a) * q + N * np.sqrt(1 - q * q); esc += sc.ray(V + N * 2e-4, dd, 0, dist)[1] < 0
    o = esc / spp > .05; A, inv = lap(V, T); x = np.zeros(A.shape[0]); np.maximum.at(x, inv, o.astype('f8'))
    for _ in range(rings): x = np.maximum(x, (A @ x > 1e-9).astype('f8'))
    return x[inv] > 0
def sc_of(ps): o = 0; V, F = [], []; [(V.append(p.V), F.append(T3(p) + sum(len(v) for v in V[:-1]))) for p in ps]; return Scene(np.concatenate(V), np.concatenate(F))
def cull(p, ok): # drop faces with no visible corner
    F = p.F[ok[p.F].any(1)]; u, inv = np.unique(F, return_inverse=True); q = Part(p.name, p.mat, p.V[u], inv.reshape(F.shape), p.UV[u], p.paint, W=p.W[u], col=p.col[u], chart=p.chart[u], two=p.two, meta=p.meta); return q
by = {p.name: p for p in cos}; sh = sc_of([by['cuirass'], by['lamellae'], by['cuirass_rim']]); ch = by['choli']; t = T3(ch); i = cos.index(ch); d_cu = Scene(by['cuirass'].V, T3(by['cuirass'])).near(ch.V)[3]; d_rim = cKDTree(by['cuirass_rim'].V).query(ch.V)[0]; zr = by['cuirass_rim'].V; near_rim = zr[cKDTree(zr).query(ch.V)[1]]; hit = Scene(by['cuirass'].V, T3(by['cuirass'])).ray(ch.V - vnormals(ch.V, t) * .012, vnormals(ch.V, t), 0, .06)[1] >= 0; ok = ~(hit & (d_rim > .013) & (ch.meta['t'] < .14)); cos[i] = cull(ch, ok); print('choli', len(t), '->', len(T3(cos[i])))
cover = sc_of([ch, by['cuirass'], by['sash'], pl, pr, by['bracer_L'], by['bracer_R'], by['wrist_wrap'], by['armlet_L'], by['armlet_R']]); ok = vis(B.v, B.n, B.T, cover, dist=.35, rings=2)
tor = BW[:, [i for i, n in enumerate(rig.names[:nB]) if any(q in n for q in ('hips', 'spine', 'thigh', 'shin'))]].sum(1) > .6; cb = ch.V[ch.meta['hem']] if 'hem' in ch.meta else ch.V; dq = Scene(ch.V, T3(ch)).near(B.v)[3]; dh = cKDTree(cb).query(B.v)[0]; ok &= ~(tor & (B.v[:, 2] > .43) & (B.v[:, 2] < 1.16)); ok &= ~((dq < .012) & (dh > .016)); ok &= ~(tor & (B.v[:, 2] > 1.1) & (B.v[:, 2] < 1.30))
hm = Scene(hair[1].V, T3(hair[1])); okh = vis(B.v, B.n, B.T, hm, dist=.02, rings=2); ok &= okh | (B.headw < .5) | (B.v[:, 2] < 1.5)
fq = B.f[B.qb]; kf = ok[fq].any(1); f = fq[kf]; u0 = B.uv[B.qb][kf] * [1, -1] + [0, 1]; V, F, U, src = unweld(B.v, f, u0); body = Part('body', 'skin', V, F, U, 'skin', W=grow(BW[src])); body.meta.update(src=src, n=B.n[src]); print('body', B.qb.sum(), '->', len(F), 'quads')
# charts of the body
T = T3(body); nc, lab = sp.csgraph.connected_components(sp.coo_matrix((np.ones(len(T) * 2), (T[:, [0, 1]].ravel(), T[:, [1, 2]].ravel())), (len(V),) * 2)); body.chart = lab; e1 = V[T[:, 1]] - V[T[:, 0]]; e2 = V[T[:, 2]] - V[T[:, 0]]; u1 = U[T[:, 1]] - U[T[:, 0]]; u2 = U[T[:, 2]] - U[T[:, 0]]; a3 = np.linalg.norm(np.cross(e1, e2), axis=1); a2 = np.abs(u1[:, 0] * u2[:, 1] - u1[:, 1] * u2[:, 0]); body.meta['uv0'] = U.copy()
for c in range(nc): k = lab[T[:, 0]] == c; s = np.sqrt(a3[k].sum() / a2[k].sum()); body.UV[lab == c] *= s; print('  chart', c, 'quads', (lab[F[:, 0]] == c).sum(), 'size m', np.round(np.ptp(body.UV[lab == c], axis=0), 3), 'centre', np.round(V[lab == c].mean(0), 2))
body.meta['morph'] = {m: B.d['ex_' + m][src] for m in MORPHS}
# elbows, wrists: soften the twist so a turned forearm does not wring the elbow like a sweet paper
print('elbow weights kept from MakeHuman; twist spread over the forearm')
for p in [body] + cos:
    for s in 'LR':
        iu, jf, ih = rig.ix['DEF-upper_arm.' + s], rig.ix['DEF-forearm.' + s], rig.ix['DEF-hand.' + s]; A, E = rig.poseP[iu], rig.poseP[jf]; ax = rig.poseP[ih] - E; x = ((p.V - E) @ ax) / (ax @ ax); m_ = (p.W[:, iu] + p.W[:, jf]); k = (m_ > .5) & (np.linalg.norm(p.V - E, axis=1) < .16); up = (E - A) / np.linalg.norm(E - A); y = ((p.V - E) @ nz(nz(ax) + up)); f = sstep(-.055, .065, y); f0 = p.W[:, jf] / np.maximum(m_, 1e-6); b = np.where(k, .6, 0); f1 = f0 * (1 - b) + f * b; p.W[k, jf] = (m_ * f1)[k]; p.W[k, iu] = (m_ * (1 - f1))[k]
# ------------------------------------------------ eyes, lashes, brows, mouth
face = []; d = B.d
def proxy_part(n, mat, paint, sel=None):
    f = d[f'p_{n}_f']; uv = d[f'p_{n}_uv'] * [1, -1] + [0, 1]; f, uv = (f, uv) if sel is None else (f[sel], uv[sel]); V, F, U, src = unweld(d[f'p_{n}_v'], f, uv); W = np.zeros((len(V), NJ())); W[:, rig.ix['DEF-head']] = 1; p = Part(n, mat, V, F, U, paint, W=W, two=True); i, w = d[f'p_{n}_i'][src], d[f'p_{n}_w'][src]; p.meta['morph'] = {m: (d['ex_' + m][i] * w[..., None]).sum(1) for m in MORPHS}; p.meta['n'] = vnormals(d[f'p_{n}_v'], tris(f)[0])[src]; return p
E = d['p_eyes_v'] # eyeballs: rings of vertices sit on the pupil and iris edges
for s in (1, -1):
    k = E[:, 0] * s > 0; q_ = E[k]; f_ = np.linalg.lstsq(np.c_[2 * q_, np.ones(len(q_))], (q_ ** 2).sum(1), rcond=None)[0]; c = f_[:3]; r = np.sqrt(f_[3] + c @ c) - .0001; # true sphere through the fitted shell
    th = np.array([0, .035, .075, .115, .14, .17, .22, .28, .34, .405, .47, .57, .80, 1.10, 1.42, 1.75]); nr, na = len(th), 24; a = np.arange(na + 1) * 2 * np.pi / na; bulge = .00085 * (1 - sstep(.28, .60, th)); R = r + bulge; toe = s * -.035; P = np.stack([np.sin(th)[:, None] * np.cos(a)[None], -np.broadcast_to(np.cos(th)[:, None], (nr, na + 1)), np.sin(th)[:, None] * np.sin(a)[None]], -1) * R[:, None, None]; Rz = np.array([[np.cos(toe), -np.sin(toe), 0], [np.sin(toe), np.cos(toe), 0], [0, 0, 1]]); rad = (th[:, None] / 1.75) ** .62 * .5; U = np.stack([.5 + rad * np.cos(a)[None], .5 - rad * np.sin(a)[None]], -1); p = from_grid('eye_' + ('L' if s > 0 else 'R'), 'eye', P @ Rz.T + c, 'eye', uv=U); n_ = nz(p.V - c); t = T3(p); p.F = p.F if (vnormals(p.V, t) * n_).sum(1).mean() > 0 else p.F[:, ::-1]; W = np.zeros((len(p.V), NJ())); W[:, rig.ix['DEF-head']] = 1; p.W = W; p.meta.update(c=c, r=r); face.append(p); print('eye', s, 'centre', np.round(c, 4), 'r', round(r, 5))
ty = d['p_teeth_v'][:, 1]; face += [proxy_part('lashes', 'lash', 'lash'), proxy_part('brows', 'lash', 'brow'), proxy_part('teeth', 'mouth', 'teeth'), proxy_part('tongue', 'mouth', 'tongue')]
# ear studs and a small nose stud
def stud(name, c, n, r): prof = [(r * .9, -.001), (r, .0004), (r * .8, .0012), (r * .55, .0016), (r * .5, .0026), (r * .25, .0034), (.0001, .0036)]; p = from_grid(name, 'leather', lathe(prof, 14, 7, .05), 'bronze_plain', closed=True); R = frame(n); p.V = p.V @ R.T + c; W = np.zeros((len(p.V), NJ())); W[:, rig.ix['DEF-head']] = 1; p.W = W; return p
hv = B.v[(B.headw > .9) & B.isb]; hn = B.n[(B.headw > .9) & B.isb]
for s in (1, -1): k = hv[:, 0] * s > .05; q = hv[k]; e = q[np.argmax(q[:, 0] * s)]; ear = q[np.linalg.norm(q - e, axis=1) < .035]; lob = ear[np.argmin(ear[:, 2] + np.abs(ear[:, 1] - e[1]) * .2)] + [0, 0, .005]; Q, t, uv, _ = B.sc.near(lob[None] + [s * .006, -.002, 0]); nn = nz(B.sc.bary(t, uv, B.n)[0]); cos.append(stud('ear_stud_' + 'LR'[s < 0], Q[0] + nn * .0008, nn, .0046)); print('lobe', np.round(Q[0], 3))
ns = hv[np.argmin(hv[:, 1])]; tgt = ns + np.array([.0135, .0145, .0015]); Q, t, uv, _ = B.sc.near(tgt[None] + [.006, -.002, 0]); nn = nz(B.sc.bary(t, uv, B.n)[0]); cos.append(stud('nose_stud', Q[0] + nn * .0002, nn, .0014)); print('nose', np.round(ns, 3), np.round(Q[0], 3))
for p in cos:
    if p.name in ('ear_stud_L', 'ear_stud_R', 'nose_stud'): p.meta['rigidhead'] = 1
parts = [body] + face + cos + out + hair
def simplify(items): # items: (part, fraction, error, lock or None)
    import subprocess; job, bb = [], []
    for p, k, err, lock in items:
        t = T3(p); n = p.meta.get('n'); n = vnormals(p.V, t) if n is None else n; u = p.UV / max(1e-6, np.ptp(p.UV, axis=0).max()); q = len(p.V); job.append(dict(name=p.name, nv=q, ni=t.size, target=int(t.size * k), err=err, lock=lock is not None)); bb += [p.V.astype('f4').tobytes(), np.concatenate([n, u, u[:, :1] * 0], 1).astype('f4').tobytes(), (np.zeros(q, 'u1') if lock is None else lock.astype('u1')).tobytes() + b'\0' * (-q % 4), t.astype('u4').tobytes()]
    json.dump(job, open(S + '/simp.json', 'w')); open(S + '/simp.bin', 'wb').write(b''.join(bb)); subprocess.run(['node', HERE + '/simp.mjs', S + '/simp.json', S + '/simp.bin', S + '/simp.out'], check=True); n = json.load(open(S + '/simp.out.json')); ix = np.fromfile(S + '/simp.out', 'u4').astype('i8'); o = 0
    for (p, *_), k in zip(items, n):
        t = ix[o:o + k].reshape(-1, 3); o += k; u, inv = np.unique(t, return_inverse=True); nv = len(p.V); N0 = p.meta.get('n'); N0 = vnormals(p.V, T3(p)) if N0 is None else N0; p.meta['n'] = N0[u]; p.V, p.UV, p.W, p.col, p.chart = p.V[u], p.UV[u], p.W[u], p.col[u], p.chart[u]; t = inv.reshape(t.shape); p.F = np.concatenate([t, t[:, 2:]], 1)
        for a in ('rc', 'src', 'uv0', 't', 'hem'):
            if a in p.meta and len(np.atleast_1d(p.meta[a])) == nv: p.meta[a] = p.meta[a][u]
        if 'morph' in p.meta: p.meta['morph'] = {m: x[u] for m, x in p.meta['morph'].items()}
if __name__ == '__main__':
    P = {p.name: p for p in parts}; lk = body.V[:, 2] * 0 + ((body.chart == body.chart[np.argmax(body.V[:, 2])]) & (body.V[:, 2] < 1.64) & (body.V[:, 1] < -.05))
    simplify([(body, .70, .004, lk), (P['choli'], .36, .012, None), (P['teeth'], .20, .03, None), (P['tongue'], .5, .03, None), (P['sash'], .5, .02, None), (P['wrist_wrap'], .6, .01, None), (P['hair_cards'], .74, .02, None), (P['belt_studs'], .62, .05, None), (P['boss_f'], .8, .01, None), (P['boss_b'], .7, .02, None), (P['buckle_lotus'], .6, .02, None), (P['armlet_lotus_L'], .5, .03, None), (P['armlet_lotus_R'], .5, .03, None), (P['cowl'], .9, .02, None)])
    for p in parts: p.W = top4(p.W); p.tris = len(T3(p))
    mats = {}; [mats.__setitem__(p.mat, mats.get(p.mat, 0) + p.tris) for p in parts]; print(mats, 'total', sum(mats.values())); pickle.dump(dict(parts=parts, rig=rig), open(S + '/asm.pkl', 'wb')); print('joints', len(rig.names), 'hipScale', rig.hipScale)
