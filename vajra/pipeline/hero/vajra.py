"""The weapon in its two lives. asthi: a sage's thigh bone, its ends grown into paired prongs, bound in copper wire. vajra: the same haft reforged, lotus collars, five prongs closing on a crystal seam.
Modelled along +Z, exported along +Y. 0.95 m, grip at the origin. -> assets/models/vajra.glb     python3 vajra.py [fast] [look]"""
import sys, pickle, json, subprocess; from geo import *; import atlas as A; from atlas import *; import export as X; from costume_helpers import tube_grid
OUT = os.path.join(ROOT, 'assets/models/vajra.glb'); rng = np.random.default_rng(12); T3 = lambda p: tris(p.F)[0]; HALF = .475
# ================================================================ bone: a smooth union of capsule chains, meshed with surface nets
def curve(C, n=48): return spline(np.array(C, 'f8'), n)
def bone():
    shaft = curve([(0, 0, -.30), (.0035, 0, -.16), (.005, 0, 0), (.003, 0, .16), (0, 0, .30)], 60); zt = np.linspace(-1, 1, 60); rs = .0155 + .0035 * np.abs(zt) ** 2.2 + .0125 * sstep(.72, .97, np.abs(zt)) - .004 * sstep(.95, 1., np.abs(zt)); axes = [(shaft, rs, (1, .86))]
    for s in (1, -1):
        for q in (1, -1):
            k = q * s; C_ = curve([(k * .010, 0, s * .285), (k * .032, .004 * q, s * .325), (k * .046, .006 * q, s * .372), (k * .042, .002, s * .418), (k * .024, -.003 * q, s * .455), (k * .014, -.004 * q, s * .4745)], 40); u = np.linspace(0, 1, 40); r = .0185 * (1 - u) ** .62 * (1 - .25 * np.sin(np.pi * u)) + .0022 + .0030 * np.exp(-((u - .30) / .08) ** 2); axes.append((C_, r, (1, 1)))
        axes.append((curve([(0, -.016 * s, s * .292), (0, .0, s * .300), (0, .017 * s, s * .288)], 12), np.full(12, .0135), (1, 1))) # condyles
    h = .00175; lo = np.array([-.075, -.045, -.485]); dim = np.ceil(np.array([.150, .090, .970]) / h).astype(int) + 1; g = np.stack(np.meshgrid(*[np.arange(d) * h for d in dim], indexing='ij'), -1).reshape(-1, 3) + lo; f = np.full(len(g), .05)
    for C_, r, (sx, sy) in axes:
        m = ((g > C_.min(0) - .045) & (g < C_.max(0) + .045)).all(1); q = g[m]; from scipy.spatial import cKDTree; t = cKDTree(C_); d, i = t.query(q); i = np.clip(i, 1, len(C_) - 2); best = np.full(len(q), 9.)
        for o in (-1, 0): a, b = C_[i + o], C_[i + o + 1]; e = b - a; u = np.clip(((q - a) * e).sum(1) / (e * e).sum(1), 0, 1); w = q - a - e * u[:, None]; w = w / [sx, sy, 1]; best = np.minimum(best, np.linalg.norm(w, axis=1) - (r[i + o] * (1 - u) + r[i + o + 1] * u))
        k = .014; a = f[m]; hh = np.clip(.5 + .5 * (a - best) / k, 0, 1); f[m] = a * (1 - hh) + best * hh - k * hh * (1 - hh)
    # furrow where the two prongs part, linea aspera along the shaft, and a little honest unevenness
    an = np.arctan2(g[:, 1], g[:, 0]); rr = np.hypot(g[:, 0], g[:, 1]); f -= .0012 * np.exp(-((an - 1.45) / .22) ** 2) * (np.abs(g[:, 2]) < .24) * np.exp(-(f / .004) ** 2); f += .0030 * np.exp(-(g[:, 0] / .007) ** 2) * sstep(.300, .322, np.abs(g[:, 2])); N_ = lambda s, k: samp(tile(3.), g[:, 0] / s * 3 + g[:, 1] / s * 2 + k, g[:, 2] / s * 3 + g[:, 1] / s * 2.3); f += .00055 * N_(.035, 3) + .00025 * N_(.012, 40); F_ = f.reshape(dim)
    V, F = nets(F_, h, lo); t = tris(F)[0]; V = smooth(V, t, 2, .5); return V, t, axes
def nets(f, h, lo): # naive surface nets
    s = f < 0; c = np.zeros(np.array(f.shape) - 1, 'i2')
    for i in (0, 1):
        for j in (0, 1):
            for k in (0, 1): c += s[i:f.shape[0] - 1 + i, j:f.shape[1] - 1 + j, k:f.shape[2] - 1 + k]
    act = (c > 0) & (c < 8); ix = np.argwhere(act); idm = np.full(act.shape, -1); idm[act] = np.arange(len(ix)); P = np.zeros((len(ix), 3)); n = np.zeros(len(ix)); cor = [(i, j, k) for i in (0, 1) for j in (0, 1) for k in (0, 1)]
    for a in cor:
        for ax in range(3):
            if a[ax]: continue
            b = list(a); b[ax] = 1; fa = f[tuple((ix + a).T)]; fb = f[tuple((ix + b).T)]; m = (fa < 0) != (fb < 0); t = np.where(m, fa / np.where(m, fa - fb, 1), 0); p = np.array(a, 'f8')[None] + np.eye(3)[ax][None] * t[:, None]; P += p * m[:, None]; n += m
    P = (P / n[:, None] + ix) * h + lo; Q = []
    for ax in range(3):
        u, v = (ax + 1) % 3, (ax + 2) % 3; sl = [slice(None)] * 3; sl2 = list(sl); sl[ax] = slice(0, -1); sl2[ax] = slice(1, None); a, b = s[tuple(sl)], s[tuple(sl2)]; e = np.argwhere(a != b); inb = (e[:, u] > 0) & (e[:, v] > 0) & (e[:, u] < f.shape[u] - 1) & (e[:, v] < f.shape[v] - 1); e = e[inb]; fl = a[tuple(e.T)]; U, W = np.eye(3, dtype=int)[u], np.eye(3, dtype=int)[v]; q = np.stack([idm[tuple((e - d).T)] for d in (0 * U, U, U + W, W)], 1); q[~fl] = q[~fl][:, ::-1]; Q.append(q)
    return P, np.concatenate(Q)
def unwrap(V, T, axes): # cylinder chart round whichever axis a triangle belongs to
    c = V[T].mean(1); D = np.stack([np.min(np.linalg.norm(c[:, None] - C_[None, ::2], axis=2) - r[::2], axis=1) + (0 if i == 0 else .0035) for i, (C_, r, _) in enumerate(axes[:1] + [a for a in axes[1:] if len(a[0]) == 40])], 1); own = D.argmin(1); own[np.abs(c[:, 2]) < .300] = 0; own = own + 1; own[(own == 1) & (c[:, 2] < 0)] = 0; L_ = axes[:1] + axes[:1] + [a for a in axes[1:] if len(a[0]) == 40]; VV, FF, UU, CH = [], [], [], []; o = 0
    for i, (C_, r, _) in enumerate(L_):
        t = T[own == i]
        if not len(t): continue
        tg = nz(np.gradient(C_, axis=0)); al = np.r_[0, np.cumsum(np.linalg.norm(np.diff(C_, axis=0), axis=1))]; P = V[t].reshape(-1, 3); d = ((P[:, None] - C_[None]) ** 2).sum(2).argmin(1); r0 = np.array([0, -1., 0]); e1 = nz(r0 - tg * (tg @ r0)[:, None]); e2 = np.cross(tg, e1); w = P - C_[d]; s = al[d] + (w * tg[d]).sum(1); an = np.arctan2((w * e2[d]).sum(1), (w * e1[d]).sum(1)).reshape(-1, 3); an = np.where(np.ptp(an, axis=1)[:, None] > np.pi, np.where(an < 0, an + 2 * np.pi, an), an); rad = .0185 if i < 2 else .0135; uv = np.stack([an.reshape(-1) * rad, -s], 1); key = np.round(np.c_[t.reshape(-1), uv * 1e5]).astype('i8'); _, ix, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); VV.append(t.reshape(-1)[ix]); FF.append(inv.reshape(-1, 3) + o); UU.append(uv[ix]); CH.append(np.full(len(ix), i)); o += len(ix)
    src = np.concatenate(VV); return src, np.concatenate(FF), np.concatenate(UU), np.concatenate(CH)
def simp(V, N, T, n, err=.01): json.dump([dict(name='bone', nv=len(V), ni=int(T.size), target=n * 3, err=err, lock=False, w=[.35, .35, .35, 0, 0, 0])], open(S + '/v.json', 'w')); q = len(V); open(S + '/v.bin', 'wb').write(V.astype('f4').tobytes() + np.c_[N, np.zeros((q, 3))].astype('f4').tobytes() + b'\0' * (q + (-q % 4)) + T.astype('u4').tobytes()); subprocess.run(['node', HERE + '/simp.mjs', S + '/v.json', S + '/v.bin', S + '/v.out'], check=True); t = np.fromfile(S + '/v.out', 'u4').reshape(-1, 3).astype('i8'); return t
def build_asthi():
    V, T, axes = bone(); N = vnormals(V, T); t = simp(V, N, T, 9500); src, F, U, ch = unwrap(V, t, axes); ps = [Part('bone', 'asthi', V[src], np.c_[F, F[:, 2:]], U, 'bone', chart=ch, meta=dict(n=N[src]))]; sc = Scene(V, T); shaft = axes[0][0]; cen = lambda z: np.stack([np.interp(z, shaft[:, 2], shaft[:, j]) for j in (0, 1)], -1)
    def around(z, a, off): d = np.stack([np.sin(a), -np.cos(a), 0 * a], -1); c = np.c_[cen(z), z]; r, _, _ = sc.ray(c + d * .08, -d, 0, .08); return c + d * (.08 - r + off)[:, None], d
    for z0, z1, nm in ((-.262, -.212, 'a'), (.212, .262, 'b'), (-.118, -.096, 'c'), (.096, .118, 'd')): # copper wire, laid close, ends tucked
        turns = (z1 - z0) / .00245; k = int(turns * 17); a = np.linspace(0, turns * 2 * np.pi, k); z = z0 + (z1 - z0) * np.linspace(0, 1, k) + .00022 * np.sin(a * .37) ; X_, _ = around(z, a, .0009); G = tube_grid(X_, .00122, 5); p = from_grid('wire_' + nm, 'asthi', G, 'copper'); p.UV[:, 0] *= .06; ps.append(p)
    a = np.linspace(0, 2 * np.pi, 33); z = np.linspace(.094, -.094, 40); G = np.array([around(np.full(33, zz), a, .0026 - .0016 * sstep(.085, .094, abs(zz)))[0] for zz in z]); ps.append(from_grid('grip', 'asthi', G, 'grip'))
    return ps
# ================================================================ gold
def ringpart(name, prof, n, paint='gold', petals=0, amp=0.): return from_grid(name, 'vajra', lathe(prof[::-1] if prof[0][1] > prof[-1][1] else prof, n, petals, amp), paint, closed=True)
def petal(r0, r1, z0, z1, width, lift, nu=6, nv=5): # one petal standing off the collar: base radius r0 at z0, tip r1 at z1
    u = np.linspace(0, 1, nu)[:, None]; v = np.linspace(-1, 1, nv)[None]; w = width * np.sin(np.pi * np.clip(.18 + .80 * u, 0, 1)) ** .8; w[-1] = width * .04; r = r0 + (r1 - r0) * u + lift * np.sin(np.pi * u) + .0016 * u ** 4; z = z0 + (z1 - z0) * u; a = v * w / np.maximum(r, .004); rr = r - .0016 * v ** 2 * 1. + .0007 * (1 - np.abs(v)) ** 2; return np.stack([rr * np.sin(a), -rr * np.cos(a), np.broadcast_to(z, a.shape)], -1)[::-1]
def spin(G, a): c, s = np.cos(a), np.sin(a); return G @ np.array([[c, s, 0], [-s, c, 0], [0, 0, 1]])
def build_vajra():
    half = []; add = half.append
    # grip half: fluted barrel, bead rings, lotus collar, all for z > 0 and mirrored
    z = np.linspace(0, .070, 15); add(ringpart('barrel', [(.0158 + .0026 * np.cos(z_ / .070 * np.pi / 2) ** 2, z_) for z_ in z], 40, 'barrel'))
    add(ringpart('collar', [(.0155, .069), (.0188, .0705), (.0205, .073), (.0205, .0755), (.0180, .0780), (.0160, .0800), (.0165, .0830), (.0192, .0850), (.0196, .0880), (.0170, .0905), (.0158, .0960), (.0175, .1030), (.0230, .1110), (.0262, .1180), (.0270, .1235), (.0262, .1275), (.0215, .1300), (.0100, .1310), (.0001, .1312)], 40))
    bead = lathe([(.0001, -.0021), (.0015, -.0015), (.0021, 0), (.0015, .0015), (.0001, .0021)], 7)
    V, F, U = [], [], []; o = 0; b = from_grid('b', 'vajra', bead, 'gold', closed=True)
    for zc, rad, n in ((.0813, .0182, 26), (.1290, .0238, 34)):
        for i in range(n): a = 2 * np.pi * i / n; V.append(b.V + [rad * np.sin(a), -rad * np.cos(a), zc]); F.append(b.F + o); U.append(b.UV); o += len(b.V)
    add(Part('beads', 'vajra', np.concatenate(V), np.concatenate(F), np.concatenate(U), 'gold'))
    for tier, (n, r0, r1, z0, z1, w, lf, ph) in enumerate(((12, .0160, .0285, .0950, .1270, .0072, .0035, 0), (12, .0165, .0330, .0930, .1160, .0078, .0040, .5))):
        V, F, U = [], [], []; o = 0
        for i in range(n): q = from_grid('p', 'vajra', spin(petal(r0, r1, z0, z1, w, lf), 2 * np.pi * (i + ph) / n), 'petal'); V.append(q.V); F.append(q.F + o); U.append(q.UV); o += len(q.V)
        add(Part(f'petals{tier}', 'vajra', np.concatenate(V), np.concatenate(F), np.concatenate(U), 'petal'))
    # five prongs: spring from the lotus, swell, close on the point
    u = np.linspace(0, 1, 34); C_ = curve([(.0150, 0, .1240), (.0330, 0, .1480), (.0530, 0, .1900), (.0590, 0, .2450), (.0520, 0, .3100), (.0385, 0, .3800), (.0210, 0, .4300), (.0070, 0, .4580)], 34); tg = nz(np.gradient(C_, axis=0)); nrm = np.stack([tg[:, 2], 0 * u, -tg[:, 0]], 1); sd = np.array([0, 1., 0]); w = .0074 * (1 - .78 * sstep(.35, 1, u)) * (.82 + .3 * np.exp(-((u - .16) / .09) ** 2)); d = .0088 * (1 - .74 * sstep(.35, 1, u)) * (.85 + .35 * np.exp(-((u - .16) / .09) ** 2)); na = 12; th = np.arange(na) * 2 * np.pi / na; sec = np.stack([np.cos(th) * (1 + .18 * np.cos(2 * th)), np.sin(th) * (1 - .10 * np.cos(2 * th))], 1); pr = C_[:, None] + nrm[:, None] * (sec[None, :, :1] * d[:, None, None]) + sd * (sec[None, :, 1:] * w[:, None, None]); pr[-1] = C_[-1] + (pr[-1] - C_[-1]) * .25; pr = np.swapaxes(np.concatenate([pr, pr[:, :1]], 1), 0, 1)
    curl = curve([(.0450, 0, .1640), (.0580, 0, .1690), (.0715, 0, .1800), (.0775, 0, .1960), (.0760, 0, .2120), (.0800, 0, .2230), (.0870, 0, .2240)], 16); cg = tube_grid(curl, .0054 * (1 - np.linspace(0, 1, 16)) ** .7 + .0007, 7)
    for i in range(5):
        a = 2 * np.pi * i / 5; q = from_grid(f'prong{i}', 'vajra', spin(pr, a), 'prong'); q.chart[:] = 0; add(q); add(from_grid(f'curl{i}', 'vajra', spin(cg, a), 'gold'))
    add(ringpart('finial', [(.0100, .4470), (.0118, .4490), (.0118, .4515), (.0098, .4535), (.0092, .4560), (.0066, .4620), (.0034, .4690), (.0001, .4752)], 20, 'gold')); # the bud in which the prongs close
    # crystal seam: a long six-sided shard held between the prongs, and its thin lights in the haft
    k = 6; zs = np.array([.1290, .150, .215, .300, .380, .4380]); rs = np.array([.0085, .0125, .0165, .0150, .0095, .0006]); g = np.random.default_rng(3); jit = 1 + g.normal(0, .07, (len(zs), k)); G = np.stack([rs[:, None] * jit * np.sin(np.arange(k) * np.pi / 3 + .3 * zs[:, None] * 4), -rs[:, None] * jit * np.cos(np.arange(k) * np.pi / 3 + .3 * zs[:, None] * 4), np.broadcast_to(zs[:, None], jit.shape) + g.normal(0, .003, jit.shape) * (rs[:, None] > .002)], -1); G = np.concatenate([G, G[:, :1]], 1); fl = gridF(len(zs), k + 1); Vq = G.reshape(-1, 3)[fl]; facets = []
    for q_ in Vq: # flat facets, each split fine enough to keep crisp
        n_ = nz(np.cross(q_[2] - q_[0], q_[3] - q_[1])); facets.append((q_, n_))
    V = np.concatenate([q_ for q_, _ in facets]); N = np.concatenate([np.repeat(n_[None], 4, 0) for _, n_ in facets]); N = np.where(((N * (V * [1, 1, 0])).sum(1) < 0)[:, None], -N, N); F = np.arange(len(V)).reshape(-1, 4); c_ = Part('crystal', 'glow', V, F, np.stack([np.tile([0, 0, 1, 1], len(facets)) * .03 + np.repeat(np.arange(len(facets)) % k, 4) * .03, V[:, 2]], 1), 'crystal', meta=dict(n=N)); tt = tris(F)[0]; gn = np.cross(V[tt[:, 1]] - V[tt[:, 0]], V[tt[:, 2]] - V[tt[:, 0]]); c_.F = F[:, ::-1] if (gn * N[tt[:, 0]]).sum(1).mean() < 0 else F; add(c_)
    add(ringpart('seam', [(.0166, .0664), (.0172, .0672), (.0172, .0684), (.0166, .0692)], 40, 'seam')); half[-1].mat = 'glow'
    out = []
    for p in half:
        out.append(p); q = Part(p.name + '_m', p.mat, p.V * [1, 1, -1], p.F[:, ::-1].copy(), p.UV.copy(), p.paint, chart=p.chart.copy(), meta=dict(n=p.meta['n'] * [1, 1, -1]) if 'n' in p.meta else {}); out.append(q)
    for p in out: # outward winding
        if p.name.startswith(('crystal',)): continue
        t = T3(p); n = vnormals(p.V, t)
        if p.name.startswith(('prong', 'curl')): i = int(p.name.strip('_m')[-1]); a = 2 * np.pi * i / 5; L_ = C_ if p.name.startswith('prong') else curl; Lc = spin(L_, a) * ([1, 1, -1] if p.name.endswith('_m') else [1, 1, 1]); from scipy.spatial import cKDTree; c = Lc[cKDTree(Lc).query(p.V)[1]]; sg = ((p.V - c) * n).sum()
        elif p.name.startswith('beads'): sg = 1 if (np.cross(b.V[b.F[9, 2]] - b.V[b.F[9, 0]], b.V[b.F[9, 3]] - b.V[b.F[9, 1]]) @ b.V[b.F[9]].mean(0)) > 0 else -1; sg = sg * (1 if not p.name.endswith('_m') else 1); q0 = p.F[9]; c0 = p.V[: len(b.V)].mean(0); sg = np.cross(p.V[q0[2]] - p.V[q0[0]], p.V[q0[3]] - p.V[q0[1]]) @ (p.V[q0].mean(0) - c0)
        else: sg = (p.V * [1, 1, 0] * n).sum()
        if sg < 0: p.F = p.F[:, ::-1]
    return out
# ================================================================ paint
def paint_asthi(p, c):
    u, v, P, N, ao = c['u'], c['v'], c['P'], c['N'], c['ao']; z = P[:, 2]; n1, n2_, n3_ = fbm3(P, N, .05, 1), fbm3(P, N, .012, 2), fbm3(P, N, .0035, 3); occ = np.clip(1 - ao, 0, 1)
    if p.paint == 'copper': al = mixc(np.array([.66, .33, .19]) * (1 + .1 * n2_)[:, None], (.060, .035, .025), np.clip(sstep(.25, .8, occ * 1.3 + .1 * n2_), 0, 1)); ver = np.clip(sstep(.9, 1.7, n1 + .6 * n2_ + occ), 0, 1) * .55; al = mixc(al, (.10, .22, .17), ver); return dict(alb=al, metal=1 - .8 * ver, rough=np.clip(.30 + .08 * n2_ + .4 * ver, .2, 1), h=.00003 * n3_)
    if p.paint == 'grip': q = v / .0150 + c['un']; f = q % 1; ed = np.exp(-(f / .06) ** 2) + np.exp(-((1 - f) / .06) ** 2); f1, f2 = worley(u, v, .0016, 1); al = np.array([.062, .030, .017]) * (1 + .2 * n1 + .12 * n2_)[:, None]; w = np.clip(.55 * sstep(.2, 1.4, n1 + .5 * n2_) + .25 * f * (f < .9), 0, 1); al = mixc(al, (.17, .095, .052), w * .6); al = mixc(al, (.012, .007, .005), np.clip(ed, 0, 1) * .9); return dict(alb=al, rough=np.clip(.56 - .12 * w + .05 * n2_, .3, .9), metal=0 * u, h=.0009 * f * (1 - sstep(.93, 1, f)) - .00006 * np.exp(-(f2 / .16) ** 2))
    s = -c['g'](p.UV)[:, 1]; an = c['g'](p.UV)[:, 0]; shaft = np.abs(z) < .296; a = np.arctan2(P[:, 0], -P[:, 1]); al = np.array([.50, .375, .225]) * (1 + .07 * n1 + .06 * n2_)[:, None]; al = mixc(al, (.235, .125, .058), np.clip(.40 + .34 * n1 + .20 * n2_, 0, .88)); al = al * (1 - .16 * np.clip(n3_, 0, 2))[:, None]; grain = n2(an * 1.0, s * .05, .0011, 5); al = al * (1 + .045 * grain)[:, None]; pits = np.maximum(0, fbm3(P, N, .0011, 8) - 1.0) * (.25 + .75 * sstep(.24, .31, np.abs(z)) * sstep(.40, .33, np.abs(z))) + .6 * np.maximum(0, n3_ - 1.9); _, cr = worley(an * .5 + .006 * n2_, s * .11, .012, 4); crk = np.exp(-(cr / .020) ** 2) * (n1 > -.1); h = -.0005 * np.clip(pits, 0, 1) - .00045 * crk + .000035 * grain; cav = np.clip(pits * 1.4, 0, 1) * .8 + crk * .9
    # etched marks: rings, chevrons, sun and water signs, on the shaft between the grip and the wire, and on the prongs
    az_ = np.abs(z); e = np.zeros(len(z)); R_ = .0185; L_ = lambda d, w: 1 - sstep(w * .5, w * .5 + .0005, np.abs(d)); on_ = shaft & (az_ > .122) & (az_ < .208)
    for zc in (.1235, .1262, .2040, .2068): e = np.maximum(e, L_(az_ - zc, .0009) * shaft)
    k = a / (2 * np.pi) * 9; e = np.maximum(e, L_(np.abs((k % 1) - .5) * .0095 - (az_ - .130), .0010) * ((az_ > .128) & (az_ < .1365))); k = a / (2 * np.pi) * 4 + .5 * (z > 0); cx = ((k % 1) - .5) * 2 * np.pi * R_ / 4; cz = az_ - .156; rr = np.hypot(cx, cz); th = np.arctan2(cz, cx); e = np.maximum(e, (L_(rr - .0052, .0010) + L_(rr - .0022, .0010) + L_(((th / (2 * np.pi) * 12) % 1 - .5) * rr * .52, .0008) * ((rr > .0066) & (rr < .0098))) * (np.abs(cz) < .0120)); e = np.maximum(e, np.maximum.reduce([L_(az_ - (.178 + i * .0040 + .0013 * np.sin(a * 8)), .0010) for i in range(3)])); k = a / (2 * np.pi) * 14; e = np.maximum(e, L_(np.hypot(((k % 1) - .5) * 2 * np.pi * R_ / 14, az_ - .1955), .0026)); e = e * shaft
    pz = ~shaft & (az_ > .33) & (az_ < .43); e = np.maximum(e, L_((((az_ - .33) / .0125) % 1 - .5) * .0125, .0009) * pz * (np.cos(a * 1.0) > .15)); brk = np.clip(.8 + .35 * n2_, 0, 1); h -= .0007 * e * brk; cav = np.maximum(cav, e * brk); al = mixc(al, (.045, .020, .011), np.clip(cav, 0, 1) * .88); near = np.maximum(sstep(.018, 0, np.abs(az_ - .105)), sstep(.016, 0, np.abs(az_ - .237) - .012)); al = mixc(al, (.20, .105, .052), np.clip(near * .45 + .15 * n2_ * near, 0, .6)); al = al * (1 - .55 * occ)[:, None] ** np.array([.8, 1, 1.15]); tipw = sstep(.43, .475, az_); al = mixc(al, (.60, .50, .36), tipw * .35); return dict(alb=np.clip(al, .005, .85), rough=np.clip(.44 + .06 * n2_ + .3 * np.clip(cav, 0, 1) - .10 * sstep(.13, .09, az_), .25, .95), metal=0 * u, h=h)
def paint_vajra(p, c):
    u, v, P, N, ao = c['u'], c['v'], c['P'], c['N'], c['ao']; n1, n2_ = fbm3(P, N, .04, 11), fbm3(P, N, .009, 12); occ = np.clip(1.15 - ao * 1.15, 0, 1); a = np.arctan2(P[:, 0], -P[:, 1]); az_ = np.abs(P[:, 2]); gold = np.array([.94, .62, .235]); dark = np.array([.155, .088, .046]); cav = occ * .9; h = 0 * u; dm = 0 * u
    if p.paint == 'petal': x = np.abs(c['un'] - .5) * 2; vein = np.exp(-((u - c['ext'][:, 0] / 2) / .0006) ** 2); cav = cav + vein * .5; h = -.0002 * vein; dm = sstep(.45, .0, c['vn'] if True else 0) * .0
    if p.paint == 'prong': # inlaid channel down the spine, leaf scrolls at the root
        s = c['vn']; ph = c['un'] * 2 * np.pi; back = np.cos(ph); ch = sstep(.90, .97, back); dm = ch * sstep(.10, .16, s) * sstep(.93, .85, s); h = -.0006 * dm; rg = np.exp(-(((s * 26) % 1 - .5) / .16) ** 2) * sstep(.10, .14, s) * sstep(.34, .28, s) * (1 - ch); h = h + .0005 * rg; cav = cav + (1 - rg) * sstep(.10, .14, s) * sstep(.34, .28, s) * .5
    if p.paint == 'barrel': # dark bronze barrel in a gold lattice
        k1, k2 = (a / (2 * np.pi) * 10 + az_ / .0125), (a / (2 * np.pi) * 10 - az_ / .0125); l = np.maximum(sstep(.80, .90, np.abs(k1 % 1 - .5) * 2), sstep(.80, .90, np.abs(k2 % 1 - .5) * 2)); cx, cz = ((k1 + k2) % 1 - .5), 0; dots = sstep(.24, .16, np.hypot((k1 % 1) - .5 + .5 * 0, (k2 % 1) - .5)); l = np.maximum(l, dots); h = .0005 * l; dm = 1 - l; cav = cav + (1 - l) * .2
    al = gold * (1 + .05 * n1 + .05 * n2_)[:, None]; al = mixc(al, dark * (1 + .15 * n2_)[:, None], np.clip(dm, 0, 1)); g = np.clip(sstep(.35, 1.0, cav + .10 * n2_), 0, 1); al = mixc(al, (.050, .026, .014), g * .88); return dict(alb=al, metal=1 - .55 * g, rough=np.clip(.20 + .035 * n2_ + .05 * np.abs(n1) + .14 * dm + .42 * g, .12, .9), h=h + .00001 * n2_)
def paint_glow(p, c):
    P = c['P']; x = c['u'] ; z = P[:, 2]; n = fbm3(P, c['N'], .020, 21); _, cr = worley(c['u'] + .004 * n, c['v'] * .55, .016, 9); seam = np.exp(-(cr / .07) ** 2); core = .30 + .30 * np.clip(n, -1, 1); return dict(alb=np.outer(.25 + .3 * seam, [.72, .85, 1.]), rough=.10 + .1 * seam, metal=0 * z, h=.00012 * n, a=np.clip(.16 + .22 * core + .85 * seam, 0, 1) if p.paint == 'crystal' else np.full(len(z), .9))
def dump(g, parts, mi, name): # static mesh without skin
    V, N, U, F, Tg, o = [], [], [], [], [], 0
    for p in parts: tg = tangents(p.V, p.meta['n'], p.atlas, T3(p)); Tg.append(np.c_[X.to(tg[:, :3]), tg[:, 3]]); V.append(p.V); N.append(p.meta['n']); U.append(p.atlas); F.append(T3(p) + o); o += len(p.V)
    V, N, U, F, Tg = map(np.concatenate, (V, N, U, F, Tg)); pr = dict(attributes=dict(POSITION=g.acc(X.to(V).astype('f4'), 'VEC3', 5126, 34962, True), NORMAL=g.acc(nz(X.to(N)).astype('f4'), 'VEC3', 5126, 34962), TEXCOORD_0=g.acc(U.astype('f4'), 'VEC2', 5126, 34962), TANGENT=g.acc(Tg.astype('f4'), 'VEC4', 5126, 34962)), indices=g.acc(F.reshape(-1).astype('u4'), 'SCALAR', 5125, 34963), material=mi); print(name, 'tris', len(F)); return pr
if __name__ == '__main__':
    fast = 'fast' in sys.argv; a, v = build_asthi(), build_vajra(); gl = [p for p in v if p.mat == 'glow']; v = [p for p in v if p.mat != 'glow']; look_ = {}
    for ps, nm, W, fn in ((a, 'asthi', 2048, paint_asthi), (v, 'vajra', 2048, paint_vajra), (gl, 'glow', 512, paint_glow)):
        sc = Scene(np.concatenate([p.V for p in ps]), np.concatenate([T3(p) + o for p, o in zip(ps, np.cumsum([0] + [len(p.V) for p in ps]))])) if nm != 'glow' else None; layout(ps, W, dens=lambda p, c: 1.); at = Atlas(ps, W, sc, 64, .030, 2); at.paint(fn); al, n, ao, ro, me = at.finish(); save('w_' + nm, al, n, ao, ro, me)
        if nm == 'glow': em = at.a.reshape(W, W)[..., None] * np.array([.42, .70, 1.]); Image.fromarray(srgb8(em)).save(S + '/tex/w_emi_col.png')
        for p in ps: p.meta['n'] = p.meta.get('n', vnormals(p.V, T3(p)))
    pickle.dump((a, v, gl), open(S + '/vajra.pkl', 'wb')); X.ENC.update(w_asthi_col=(2048, 'e', 200), w_asthi_nrm=(2048, 'e', 220), w_asthi_orm=(2048, 'e', 170), w_vajra_col=(2048, 'e', 190), w_vajra_nrm=(2048, 'e', 230), w_vajra_orm=(2048, 'e', 190), w_glow_col=(512, 'e', 160), w_glow_nrm=(512, 'e', 200), w_glow_orm=(512, 'e', 140), w_emi_col=(512, 'e', 220)); g = X.Glb(); G = g.g; T = lambda n: g.tex(X.ktx(n, fast), n)
    for nm, met in (('asthi', 1.), ('vajra', 1.), ('glow', 0.)): o = T(f'w_{nm}_orm'); m = dict(name={'asthi': 'asthi_bone', 'vajra': 'vajra_gold', 'glow': 'vajra_glow'}[nm], pbrMetallicRoughness=dict(baseColorTexture=T(f'w_{nm}_col'), metallicRoughnessTexture=o, metallicFactor=met, roughnessFactor=1.), normalTexture=T(f'w_{nm}_nrm'), occlusionTexture=o); G['materials'].append(m)
    G['materials'][2].update(emissiveTexture=T('w_emi_col'), emissiveFactor=[1, 1, 1], extensions=dict(KHR_materials_emissive_strength=dict(emissiveStrength=3.0))); G['extensionsUsed'] = ['KHR_texture_basisu', 'KHR_materials_emissive_strength']
    G['meshes'] = [dict(name='asthi_mesh', primitives=[dump(g, a, 0, 'asthi')]), dict(name='vajra_mesh', primitives=[dump(g, v, 1, 'vajra')]), dict(name='vajra_glow_mesh', primitives=[dump(g, gl, 2, 'glow')])]; G['nodes'] = [dict(name='asthi', mesh=0), dict(name='vajra', children=[2]), dict(name='vajra_body', children=[3, 4]), dict(name='vajra_metal', mesh=1), dict(name='vajra_crystal', mesh=2)]; G['scenes'] = [dict(name='vajra_scene', nodes=[0, 1])]; raw = S + '/vajra_raw.glb'; g.save(raw); subprocess.run(['node', HERE + '/compress.mjs', raw, OUT], check=True); print(OUT, round(os.path.getsize(OUT) / 1e6, 2), 'MB')
