"""Step 7. Paints every atlas: skin 4K, cloth 4K, leather and bronze 4K, scarf 2K, eye, lash, mouth 1K (hair comes from hair.py). Linear albedo, metres for height. -> S/tex/*.png, S/final.pkl"""
import sys, pickle, time; from geo import *; import atlas as A; from atlas import *; from scipy.spatial import cKDTree
t0 = time.time(); D = pickle.load(open(S + '/asm.pkl', 'rb')); parts, rig = D['parts'], D['rig']; by = {p.name: p for p in parts}; J = {n: p for n, p in zip(rig.names, rig.poseP)}; do = sys.argv[1:] or ['skin', 'cloth', 'leather', 'scarf', 'small']
def T3(p): return tris(p.F)[0]
def whole(skip=()): V, F, o = [], [], 0; ps = [p for p in parts if p.mat not in skip]; [(V.append(p.V), F.append(T3(p))) for p in ps]; off = np.cumsum([0] + [len(v) for v in V]); return Scene(np.concatenate(V), np.concatenate([f + o for f, o in zip(F, off)]))
SC = whole(('hair', 'lash')); mix = lambda a, b, t: a * (1 - t)[:, None] + b * t[:, None] if np.ndim(a) > 1 or np.ndim(b) > 1 else a + (b - a) * t
def mixc(a, b, t): t = np.asarray(t)[:, None]; return np.asarray(a) * (1 - t) + np.asarray(b) * t
DUST = np.array([.36, .255, .165]); MADDER = lin(138, 44, 34); OCHRE = lin(182, 106, 36); ECRU = lin(205, 184, 150); INDIGO = lin(29, 40, 72); GOLDT = lin(206, 160, 78)
def line(x, c, w, s=.0003): return 1 - sstep(w / 2 - s, w / 2 + s, np.abs(x - c))
# ================================================================ bronze and leather
def bronze(c, h=0., cav=None, wear=1., tone=(.62, .375, .165)):
    P, N = c['P'], c['N']; u, v = c['u'], c['v']; n = fbm3(P, N, .012, 3); big = fbm3(P, N, .06, 9); cav = np.zeros(len(u)) if cav is None else cav; occ = np.clip(1.25 - c['ao'] * 1.25, 0, 1); pat = np.clip(sstep(.25, .85, cav * .8 + occ * .9 + n * .12 + big * .08), 0, 1); al = np.array(tone) * (1 + .07 * n + .10 * big)[:, None]; al = mixc(al, (.085, .070, .045), pat * .92); al = mixc(al, (.07, .13, .10), np.clip(sstep(.7, 1.3, pat + .35 * big) * .5, 0, 1)); scr = np.maximum(0, n2(u + .3 * v, v * 6, .0011, 5) - 1.9) * .00001; hm = .000025 * n2(u, v, .006, 12) # hammer and scratches
    return dict(alb=al, metal=1 - pat * .75, rough=np.clip(.29 + .10 * np.abs(n) * .6 + .06 * big + pat * .42, .2, .95), h=h + hm - scr)
def leather(c, tone=(.082, .040, .021), h=0., cav=None, grain=1., wear=1.):
    P, N = c['P'], c['N']; u, v = c['u'] + c['rnd'] * 3, c['v'] + c['rnd'] * 7; f1, f2 = worley(u, v, .0016, 1); g = -.00006 * np.exp(-(f2 / .16) ** 2) * grain; cr = -.00010 * np.maximum(0, n2(u, v * .35, .010, 21) - 1.1) * np.exp(-(worley(u, v * .4, .007, 2)[1] / .07) ** 2); n = fbm3(P, N, .035, 31); n_ = fbm3(P, N, .007, 32); cav = np.zeros(len(u)) if cav is None else cav; ed = np.clip(c['g'](EDGE[c['p'].name])[:, 0], 0, 1) if c['p'].name in EDGE else 0 * u; w = np.clip(sstep(.45, 1.15, ed * 1.0 + .22 * n_ + .16 * n) * wear, 0, 1); al = np.array(tone) * (1 + .22 * n + .10 * n_)[:, None]; al = mixc(al, (.20, .115, .062), w * .55); al = mixc(al, np.array(tone) * .30, np.clip(cav, 0, 1) * .85); d = np.clip((1 - c['ao']) * .6, 0, .5); al = al * (1 - d * .5)[:, None]; ds = dust(c) * .35; al = mixc(al, DUST, ds); return dict(alb=al, rough=np.clip(.52 + .07 * n_ + .10 * w + .10 * np.clip(cav, 0, 1) + ds * .5, .3, .95), metal=np.zeros(len(u)), h=h + g + cr)
def dust(c): z = c['P'][:, 2]; return np.clip(sstep(.62, .02, z) * (.55 + .30 * fbm3(c['P'], c['N'], .05, 77)) * (.6 + .5 * np.clip(c['N'][:, 2], 0, 1)), 0, .8)
EDGE = {}
for p in parts: # convexity as a wear mask
    if p.mat == 'leather' and len(p.V) < 60000: t = T3(p); n = p.meta.get('n'); n = vnormals(p.V, t) if n is None else n; L_ = smooth(p.V, t, 1, 1.) - p.V; k = -(L_ * n).sum(1); EDGE[p.name] = np.clip(k / (np.percentile(np.abs(k), 92) + 1e-9), 0, 1)
def over(a, b, t): return {k: (mixc(a[k], b[k], t) if k == 'alb' else a[k] * (1 - t) + b[k] * t) for k in a}
def stitch(x, along, c, pitch=.0052, w=.0011): s = np.abs(((along / pitch) % 1) - .5) < .33; return line(x, c, w, .00025) * s
def paint_leather(p, c):
    u, v, eu, ev = c['u'], c['v'], c['ext'][:, 0], c['ext'][:, 1]; k = p.paint
    if k in ('bronze_plain', 'bronze', 'boss'): return bronze(c)
    if k == 'rope': tw = np.abs(np.sin((u * 1. / .0062 + v / .0105) * np.pi)); return bronze(c, h=.0007 * tw, cav=1 - sstep(.1, .5, tw))
    if k == 'petal': x = np.abs(c['un'] - .5) * 2; vein = np.maximum(line(u, eu / 2, .0007, .0003), line(np.abs(u - eu / 2) - c['vn'] * eu * .30, 0, .0005, .0003) * .7); return bronze(c, h=-.00025 * vein, cav=vein * .9 + sstep(.8, 1, x) * .3)
    if k == 'vambrace': # chased bands: beads, a row of lotus petals, a creeper between
        pr = lambda w_: np.abs(((u / w_) % 1) - .5) * 2; y = c['vn']; w_ = np.maximum(.006, eu / np.round(eu / .0125)); fx = ((u / w_) % 1 - .5) * 2; b1 = np.maximum(0, 1 - ((((u / .0052) % 1 - .5) * .0052) ** 2 + ((np.minimum(np.abs(y - .17), np.abs(y - .80))) * ev) ** 2) / .0019 ** 2); yy = (y - .22) / .20; pet = (np.abs(fx) < np.sqrt(np.clip(1 - np.clip(yy, 0, 1) ** 2.2, 0, 1)) * .93) & (yy > 0) & (yy < 1); ys = (y - .22 - .2) / .36; ph = u / (eu / np.round(eu / .034)) * 2 * np.pi; cre = (ys - .5) - .27 * np.sin(ph); stem = np.exp(-(cre / .055) ** 2); cx = ((ph / np.pi + .5) % 1 - .5) * .017; sgn = np.where(np.floor(ph / np.pi + .5) % 2 == 0, 1, -1); cy = ((ys - .5) + sgn * .02) * ev * .36 + 0 * u; rr = np.hypot(cx, cy); ros = np.exp(-((rr - .0042 * (1 + .25 * np.cos(6 * np.arctan2(cy, cx)))) / .0011) ** 2); ins = (ys > 0) & (ys < 1); field = np.where(ins, np.maximum(stem, ros * .9), 0); rim = np.maximum.reduce([line(y * ev, a * ev, .0012) for a in (.13, .21, .425, .775, .835)]); h = .0007 * np.sqrt(b1) + .00045 * pet * (1 - fx ** 2) + .00045 * field + .0003 * rim; cv = np.where(ins, 1 - sstep(.1, .5, field), 0) * .75 + np.where((yy > 0) & (yy < 1) & ~pet, .9, 0) + .6 * (np.abs(y - .17) * ev < .0028) * (1 - sstep(0, .3, b1)) + .6 * (np.abs(y - .80) * ev < .0028) * (1 - sstep(0, .3, b1)); return bronze(c, h=h, cav=np.clip(cv, 0, 1))
    if k == 'armlet': y = np.abs(c['vn'] - .5) * 2; b1 = np.maximum(0, 1 - ((((u / .0058) % 1 - .5) * .0058) ** 2 + ((y - .66) * ev / 2) ** 2) / .0022 ** 2); dg = np.maximum(0, np.cos(2 * np.pi * u / .0118)) * (y < .42) * (1 - (y / .42) ** 2); return bronze(c, h=.0009 * np.sqrt(b1) + .0006 * dg, cav=np.clip(((y > .5) & (y < .82)) * (1 - sstep(0, .35, b1)) + (y < .45) * (1 - sstep(.05, .5, dg)) * .7, 0, 1))
    if k == 'lamella': # hardened, lacquered plates laced with red cord
        x, y = (c['un'] - .5) * 2, c['vn']; hx, hy = (np.abs(x) - .46) * eu / 2, np.minimum(np.abs(y - .86), np.abs(y - .965) + 9) * ev; holes = (np.hypot(hx, hy) < .0011); lace = line(np.abs(x) * eu / 2, .46 * eu / 2, .0024, .0004) * (y > .80) * (y < .93); ridge = np.exp(-(x / .10) ** 2) * (y < .76); brd = np.maximum(line(np.abs(x), .84, .06, .03), 0) * (y < .95); o = leather(c, tone=lin(74, 34, 24), h=.0009 * lace + .00030 * ridge - .00022 * brd - .0006 * holes, cav=np.clip(brd * .8 + holes + (y < .12) * .3, 0, 1), grain=.5); o['rough'] -= .12; t = lace * (.65 + .35 * np.sin((u + v) / .0008)); return over(o, dict(alb=np.broadcast_to(MADDER * .9, o['alb'].shape), rough=np.full(len(u), .85), metal=0 * u, h=o['h']), np.clip(t, 0, 1))
    if k == 'tooled': # cuirass leather: lozenge field, a lotus in each
        W_ = eu / np.round(eu / .040); hgt = .040; rn = np.floor(v / (hgt / 2)); a = u / W_; b = v / hgt; s_ = (a + b); d_ = (a - b); fs, fd = np.abs((s_ % 1) - .5) * 2, np.abs((d_ % 1) - .5) * 2; lat = np.maximum(sstep(.86, .93, fs), sstep(.86, .93, fd)); cxs, cds = ((s_ % 1) - .5), ((d_ % 1) - .5); X, Y = (cxs + cds) / 2 * W_, (cxs - cds) / 2 * hgt; r_ = np.hypot(X, Y); th = np.arctan2(Y, X); pr = .0098 * (.62 + .38 * np.abs(np.cos(4 * th)) ** .6); ros = sstep(.0008, -.0004, r_ - pr) * sstep(.0022, .0034, r_) * (.5 + .5 * np.abs(np.cos(4 * th)) ** .5); heart = sstep(.0026, .0012, r_); h = .0006 * lat + .0008 * ros + .0009 * heart; cv = (1 - np.maximum.reduce([lat, ros, heart])) * .55; top = v < .010; h = np.where(top, .0002, h); cv = np.where(top, .1, cv); return leather(c, tone=lin(84, 50, 34), h=h, cav=cv, grain=.7)
    if k in ('strap', 'belt'):
        al, ac, wa = (u, v, ev) if k == 'belt' or (p.name.startswith('bracer')) else ((v, u, eu) if p.name.startswith('cross') else (u, v, ev)); e = np.minimum(ac, wa - ac); st = stitch(e, al, .0062); gr = line(e, .0088, .0010); mid = 0 * u
        if p.name.startswith('cross') or k == 'belt': q = (al / .020) % 1 - .5; mid = np.maximum(line(np.hypot(q * .020, ac - wa / 2), .0044, .0010), line(np.hypot(q * .020, ac - wa / 2), 0, .0026)) * (1 if k != 'belt' else 1)
        o = leather(c, tone=lin(70, 42, 28) if k == 'belt' else lin(88, 54, 35), h=-.0004 * gr + .0003 * st - .0004 * mid, cav=np.clip(gr * .8 + mid * .75 + line(e, .0062, .0020, .0005) * .3, 0, 1)); return over(o, dict(alb=np.broadcast_to(lin(176, 140, 92), o['alb'].shape), rough=np.full(len(u), .8), metal=0 * u, h=o['h']), st * .85)
    if k == 'pouch': e = np.abs(c['vn'] - .12) * ev; st = stitch(e, u, 0); return leather(c, tone=lin(98, 62, 40), h=.0003 * st, cav=line(e, 0, .003) * .4)
    if k == 'wrap': # a thong wound round the palm and wrist, each turn lapping the last
        A_, E_ = J['DEF-hand.R'], J['DEF-forearm.R']; kx = nz((J['DEF-f_middle.01.R'] + J['DEF-f_ring.01.R']) / 2 - A_); X = c['P'] - A_; s_ = X @ kx; r0 = nz(np.cross(kx, [0, 0, 1.])); r1 = np.cross(kx, r0); an = np.arctan2(X @ r1, X @ r0); q = (s_ + .0045 * np.sin(an + .7)) / .0125 + an / (2 * np.pi); f = q % 1; g = np.exp(-(f / .05) ** 2) + np.exp(-((1 - f) / .05) ** 2); return leather(c, tone=lin(104, 72, 50), h=.0011 * f * (1 - sstep(.93, 1, f)), cav=np.clip(g * 1.1, 0, 1))
    return leather(c)
# ================================================================ cloth
def hi_normal(p, c):
    if 'hi' not in p.meta: return None
    G = p.meta['hi']; n = p.meta.get('hin')
    if n is None: m, k = G.shape[:2]; V = G.reshape(-1, 3); t = tris(gridF(m, k))[0]; n = vnormals(V, t).reshape(m, k, 3); r = p.meta['rc'].astype(int); lo = p.meta['n']; n = n * np.sign((n[r[:, 0], r[:, 1]] * lo).sum(1).mean()); p.meta['hin'] = n
    rc = c['g'](p.meta['rc']); return nz(np.stack([map_coordinates(n[..., j], rc.T, order=1, mode='nearest') for j in range(3)], 1))
def weave(c, sz=.0017, amp=.00010, seed=0): u, v = c['u'], c['v']; th = n2(u, v * .06, sz, 41 + seed) * .6 + n2(u * .06, v, sz, 42 + seed) * .6; sl = np.maximum(0, n2(u * .10, v, sz * 1.5, 43 + seed) - 1.6) + np.maximum(0, n2(u, v * .1, sz * 1.5, 44 + seed) - 1.7); return amp * (th + sl * 1.5), th * .5 + sl * .4
def cloth(c, col, h0=0., fade=1., d=1., rough=.86): # uneven vat dye, faded ridges, settled dust
    P, N = c['P'], c['N']; h, th = weave(c); n, big = fbm3(P, N, .025, 51), fbm3(P, N, .16, 52); al = col * (1 + .055 * th + .05 * n + .07 * big)[:, None]; oc = np.clip(1 - c['ao'], 0, 1); al = al * (1 - .42 * oc)[:, None] ** np.array([.85, 1., 1.1]); al = mixc(al, al * .75 + .25 * al.mean(1)[:, None] + .03, np.clip(.25 * n + .15, 0, .5) * fade); ds = dust(c) * d; al = mixc(al, DUST, ds * .8); o = dict(alb=np.clip(al, .004, .9), rough=np.clip(rough + .03 * n, .5, 1), metal=0 * h, h=h + h0); nn = hi_normal(c['p'], c)
    if nn is not None: o['n'] = nn
    return o
def temple(x, y, w, h): f = np.abs((x / w) % 1 - .5) * 2; return (y < h * (1 - np.floor(f * 4) / 4)) & (y > 0) # stepped 'temple' border
def border(c, e, al, base, W=.040): # woven border measured e metres in from the cloth's edge, al along it
    col = np.broadcast_to(base, (len(e), 3)).copy(); ins = e < W; col[ins] = MADDER; for_ = lambda a, b: (e > a) & (e < b); col[for_(.0025, .0042)] = GOLDT; col[for_(.0295, .0312)] = GOLDT; d = np.hypot(((al / .0125) % 1 - .5) * .0125, e - .0125); col[(np.abs(d - .0035) < .0009) | (d < .0013)] = GOLDT; z = for_(.0200, .0270); q = np.abs((al / .0070) % 1 - .5) * 2 * .0062; col[z & (np.abs(e - .0204 - q) < .0009)] = GOLDT; col[(e < W + .012) & ~(e < W) & temple(al, e - W, .014, .011)] = MADDER; t = (e < W + .012) & ~(e < W) & ~temple(al, e - W, .014, .011); col[t] = base; return col, np.where(ins, .00016, 0)
def paint_cloth(p, c):
    u, v, eu, ev = c['u'], c['v'], c['ext'][:, 0], c['ext'][:, 1]; k = p.paint; ca = c
    if k == 'antariya': e = ev - v - .075; col, h = border(c, e, u, OCHRE, .034); col = np.where((e < 0)[:, None], OCHRE, col); return cloth(c, col, np.where(e < 0, 0, h))
    if k == 'panel': e1 = ev - v; col, h = border(c, e1, u, OCHRE); e2 = np.minimum(u, eu - u); c2, h2 = border(c, e2 * 1.6, v, OCHRE); s = e2 * 1.6 < np.minimum(e1, .052); col = np.where(s[:, None], c2, col); return cloth(c, col, np.where(s, h2, h))
    if k == 'choli':
        X = c['P']; o = 0; f = 0
        for sg, s in ((1, 'L'), (-1, 'R')): a = J['DEF-upper_arm.' + s] + np.array([-sg * .01, -.01, -.045]); r = X - a; d = np.linalg.norm(r, axis=1); an = np.arctan2(r[:, 2], r[:, 0] * sg); f = f + np.exp(-(d / .085) ** 2) * sstep(.035, .080, d) * np.maximum(0, np.sin(an * 7 + 2 * n2(an * .02, d, .05, 5 + sg))) ** 1.5
        w = np.maximum(0, fbm(X[:, 0] * 1.0 + X[:, 2] * .6, X[:, 2] * 2.2 + X[:, 1], .05, 61)) ** 1.3; return cloth(c, ECRU, .0009 * f * np.clip(.6 + .5 * n2(X[:, 0], X[:, 2], .05, 66), 0, 1.4) + .0026 * w, d=.3)
    if k == 'hem': return cloth(c, np.where((np.abs(c['vn'] - .5) < .10)[:, None], GOLDT, MADDER), 0, d=.2)
    if k == 'sash': e = np.minimum(v, ev - v); col = np.where((np.abs((((v + .0035 * n2(u * .3, v * .3, .03, 73)) / .0265) % 1) - .5) < .030)[:, None], GOLDT * .8, MADDER * 1.0); f = fbm(u * .22 + v * .2, v, .013, 71); f = f + .5 * np.abs(fbm(u * .15 - v * .1, v, .022, 72)); return cloth(c, col * (1 + .10 * f)[:, None], .0024 * f, d=.2)
    return cloth(c, OCHRE)
def paint_scarf(p, c):
    u, v, eu, ev = c['u'], c['v'], c['ext'][:, 0], c['ext'][:, 1]; col = np.broadcast_to(INDIGO, (len(u), 3)).copy(); PALE = lin(150, 150, 146); n = fbm(u, v, .03, 81); col = col * (1 + .18 * n)[:, None]
    if p.paint == 'tassel': col = np.where((v < .008)[:, None], GOLDT * .8, INDIGO * .9)
    else: # tie-dyed dots in rows, thickening into a border at the ends
        px, py = u / .016, v / .016; py2 = py; row = np.floor(py2); fx = ((px + .5 * (row % 2)) % 1 - .5) * .016; fy = (py2 % 1 - .5) * .016; d = np.hypot(fx, fy) + .0004 * n2(u, v, .003, 83); ring = np.exp(-((d - .0021) / .00065) ** 2); col = mixc(col, PALE, np.clip(ring * .62, 0, 1))
        if p.paint == 'scarf_tail':
            e = ev - v
            for a, b, q in ((.012, .016, .8), (.020, .046, 1.), (.050, .054, .8), (.060, .062, .7)): z = ((e > a) & (e < b)).astype('f4'); col = mixc(col, MADDER if q == 1. else PALE, z * .92)
            z = (e > .020) & (e < .046); q = np.abs((u / .013) % 1 - .5) * 2; dm = np.abs(e - .033) / .010 + q; col[z & (np.abs(dm - .72) < .16)] = PALE; col[z & (dm < .25)] = PALE
        ed = np.minimum(u, eu - u) if p.paint == 'scarf_tail' else np.minimum(v, ev - v); col = mixc(col, MADDER * .9, ((ed > .003) & (ed < .007)).astype('f4') * .9)
    o = cloth(c, col, d=.25, rough=.78); o['h'] = o['h'] * .6; return o
# ================================================================ skin
def run_skin():
    from hair import hz, az, C as HC; ps = [p for p in parts if p.mat == 'skin']; b = ps[0]; hc = b.chart[np.argmax(b.V[:, 2])]; cz = {c: b.V[b.chart == c].mean(0) for c in np.unique(b.chart)}; inner = [c for c in np.unique(b.chart) if abs(cz[c][0]) < .04 and 1.50 < cz[c][2] < 1.59 and c != hc]; sockets = [c for c in inner if cz[c][2] > 1.56]; dens = lambda p, c: 2.25 if c == hc else .45 if c in inner else 1.15 if abs(cz[c][0]) > .4 else .95; layout(ps, 4096, dens=dens); at = Atlas(ps, 4096, SC, 48, .10); src = unsrgb(np.array(Image.open(MH + '/skins/young_caucasian_female/young_lightskinned_female_diffuse.png').convert('RGB'))); afr = unsrgb(np.array(Image.open(MH + '/skins/young_african_female/young_darkskinned_female_diffuse.png').convert('RGB'))); low = np.stack([gaussian_filter(src[..., j], 2.2) for j in range(3)], -1); hp = np.log(src.mean(-1) + .01) - np.log(low.mean(-1) + .01)
    ls = by['lashes']; lt = cKDTree(ls.V); br = by['brows']; bsc = Scene(br.V, T3(br)); bimg = np.array(Image.open(MH + '/eyebrows/eyebrow001/eyebrow001.png').convert('RGBA'))[..., 3].astype('f4') / 255; bimg = gaussian_filter(bimg, 3); eyes = [(by['eye_' + s].meta['c'], by['eye_' + s].meta['r']) for s in 'LR']; nails = None; B = Body(); HT = {n: J[n] for n in J}
    pal = {}
    for s in 'LR': a = (J[f'DEF-f_middle.01.{s}'] + J[f'DEF-f_ring.01.{s}']) / 2 - J[f'DEF-hand.{s}']; q = J[f'DEF-f_index.01.{s}'] - J[f'DEF-f_pinky.01.{s}']; n = nz(np.cross(a, q)); pal[s] = n
    from scipy.ndimage import gaussian_filter as gf; por = np.random.default_rng(4); pt = np.zeros((1024, 1024), 'f4'); pi_ = por.integers(0, 1024, (5200, 2)); pt[pi_[:, 0], pi_[:, 1]] = -por.uniform(.4, 1, 5200); pt = gf(pt, 2.1, mode='wrap'); pt /= -pt.min()
    def fn(p, c):
        P, N = c['P'], c['N']; uv = c['g'](p.meta['uv0']); ch = p.chart[T3(p)[at.tri[c['k']], 0]]; X = uv[:, 0] * 2048 - .5; Y = uv[:, 1] * 2048 - .5; s = samp(src, X, Y); l_ = np.log(np.maximum(s, 1e-3)); ref = np.log(np.array([.63, .385, .262])); rel = l_ - ref; det = samp(hp[..., None], X, Y)[:, 0]; base = np.array([.205, .099, .052]); head = ch == hc; z = P[:, 2]; n1, n2_ = fbm3(P, N, .05, 91), fbm3(P, N, .012, 92)
        tone = np.clip(rel, -1.6, .35) * np.array([.80, .78, .74]); al = base * np.exp(tone); rel2 = l_ - l_.mean(1)[:, None] - (ref - ref.mean()); red = np.clip(rel2[:, 0] - rel2[:, 1], -.3, 1.2) # lips and flushed places
        al = al * (1 + .05 * n1 + .035 * n2_)[:, None] * np.exp(det * .35)[:, None]; rough = np.full(len(z), .50) + .03 * n2_; h = np.zeros(len(z)); thick = np.full(len(z), .55)
        x, y = P[:, 0], P[:, 1]; G = lambda cx, cy, cz_, r: np.exp(-(((x - cx) / r) ** 2 + ((y - cy) / r) ** 2 + ((z - cz_) / r) ** 2)); face = head & (y < -.06) & (z > 1.44)
        # face colour zones
        flush = G(.045, -.11, 1.535, .022) + G(-.045, -.11, 1.535, .022) + .8 * G(0, -.155, 1.535, .014); al = al * (1 + np.outer(flush * .22, [1., .30, .22])); und = sum(G(s_ * .027, -.128, 1.556, .0135) for s_ in (-1, 1)); al = al * (1 - np.outer(np.clip(und, 0, 1) * .26, [.85, 1., .95])); mo = G(0, -.135, 1.500, .030); al = al * (1 - .07 * mo)[:, None]; fh = G(0, -.13, 1.63, .035); al = al * (1 + np.outer(fh * .07, [1, 1, .9]))
        lip = np.where(face & (np.abs(x) < .030) & (z > 1.485) & (z < 1.528), sstep(.34, .72, red), 0); lp = mixc(al, np.array([.215, .070, .050]) * (1 + .06 * n2_)[:, None], lip * .8); al = np.where(lip[:, None] > 0, lp, al); rough -= lip * .13; h += lip * -.00010 * np.abs(n2(x * 1.0, z * .18, .0016, 95))
        tz_ = G(0, -.15, 1.545, .020) + .8 * G(0, -.13, 1.62, .03); rough -= .085 * np.clip(tz_, 0, 1); rough += .04 * (flush > .3)
        # eye surround: kohl-dark waterline and lash roots, wet inner rim
        dl, _ = lt.query(P, distance_upper_bound=.02); near = head & (dl < .004); al = np.where(near[:, None], al * (1 - .62 * sstep(.0032, .0006, np.minimum(dl, .02)))[:, None], al); de = np.min([np.abs(np.linalg.norm(P - c_, axis=1) - r_) for c_, r_ in eyes], 0); wl = head & (de < .0022) & (face); al = np.where(wl[:, None], mixc(al, (.11, .034, .024), sstep(.0022, .0005, de) * .8), al); rough = np.where(wl, mix(rough, .18, sstep(.0022, .0005, de)), rough)
        # brows: soft shadow of skin and short hairs under the cards
        bm = head & (np.abs(z - 1.598) < .03) & (y < -.08); idx = np.nonzero(bm)[0]; Q, k_, w_, d_ = bsc.near(P[idx], .02); bu = bsc.bary(k_, w_, br.meta.get('uvb', br.UV)); a = samp(bimg, bu[:, 0] * 512, bu[:, 1] * 512) * sstep(.008, .0035, d_); al[idx] = mixc(al[idx], (.035, .020, .014), np.clip(a * .62, 0, .8)); rough[idx] += .1 * a
        # hairline: scalp darkens through fine roots
        f = z - hz(az(P)); hr = head & (f > -.016); d0 = P - HC; aa = az(P); st = n2(aa * .075, d0[:, 1] * .18 + f * .2, .0016, 97); k_ = np.where(head, np.clip(sstep(-.0060, .0026, f + .0022 * st + .0034 * n2(aa * .075, d0[:, 1] * .18 + f * .12, .00045, 96) + .0010 * n2_), 0, 1), 0); al = mixc(al, (.0135, .0092, .0076), k_ * .96); rough += k_ * .12
        # vermilion: thumb-drawn, a little smudged, at the brow centre
        q = np.hypot(x / .0029, (z - 1.6085) / .0085) + .30 * n2(x, z, .0035, 98); til = np.where(face, sstep(1.12, .78, q), 0) * (.80 + .2 * np.clip(n2(x * 3, z, .003, 99), -1, 1)); til = np.maximum(til, np.where(face, .28 * sstep(1.9, .8, np.hypot((x - .0016) / .0036, (z - 1.6155) / .0075) + .35 * n2(x, z, .003, 96)), 0)); al = mixc(al, (.36, .022, .012), np.clip(til * 1.1, 0, .96)); rough = mix(rough, .82, np.clip(til, 0, 1))
        # hands and feet
        for s_, sg in (('L', 1), ('R', -1)):
            hd = (x * sg > .36); pf = np.where(hd, sstep(.10, .62, (N @ pal[s_]) * 1.), 0); pf = np.maximum(pf, 0); al = mixc(al, np.array([.40, .215, .135]) * np.exp(np.clip(rel, -.8, .3) * .8), pf * .62)
            for fj in ('index', 'middle', 'ring', 'pinky'):
                for i_ in (1, 2, 3): j0 = J[f'DEF-f_{fj}.0{i_}.{s_}']; dd = np.linalg.norm(P - j0, axis=1); g_ = np.exp(-(dd / .0105) ** 2) * (1 - pf) * hd; al = al * (1 - np.outer(g_ * .27, [.72, 1, 1])); h = h + g_ * .00016 * n2(P @ nz(j0 - J[f'DEF-hand.{s_}']), P[:, 2] * .2, .0016, 90)
            thick = np.where(hd, .30, thick)
        sole = (z < .05) & (N[:, 2] < -.35); al = mixc(al, (.34, .20, .13), np.where(sole, .55, 0)); nl = ((np.abs(x) > .36) | (z < .05)) & (rel.mean(1) > .18) & (red < .05)
        ear = head & (np.abs(x) > .066) & (y > -.075) & (y < -.01) & (z > 1.52) & (z < 1.60); thick = np.where(ear, .12, np.where(head, .5 - .22 * np.clip(G(0, -.155, 1.535, .016), 0, 1), thick)); al = np.where(ear[:, None], al * [1.06, .97, .97], al)
        # inside of the mouth and the sockets
        inn = np.isin(ch, inner); al = np.where(inn[:, None], np.array([.105, .024, .020]) * (1 + .1 * n2_)[:, None], al); rough = np.where(inn, .35, rough)
        # pores and fine relief
        ww = np.abs(N) ** 4 + 1e-4; ww /= ww.sum(1)[:, None]; sc = 1024 / .052; pore = samp(pt, P[:, 1] * sc, P[:, 2] * sc) * ww[:, 0] + samp(pt, P[:, 0] * sc, P[:, 2] * sc) * ww[:, 1] + samp(pt, P[:, 0] * sc, P[:, 1] * sc) * ww[:, 2]; fa = np.where(head, .55 + .8 * np.clip(G(0, -.15, 1.54, .03) + G(.03, -.13, 1.535, .025) + G(-.03, -.13, 1.535, .025), 0, 1), .5) * (1 - lip) * (1 - k_); h = h + pore * .000072 * fa; f2 = (worley(P[:, 0] + .7 * P[:, 1], P[:, 2] + .3 * P[:, 1], .0014, 6)[1]); h = h - .000022 * np.exp(-(f2 / .12) ** 2) * (1 - lip) * np.where(head, .5, 1.2); h = h + det * .00016 * np.where(head, .6, 1.); al = al * (1 + pore * .06 * fa)[:, None]
        # road dust: feet, shins, a little on the forearms; sweat-tracked
        leg = sstep(.42, .03, z) * (np.abs(x) < .32); arm_ = (np.abs(x) > .24) & (z < 1.2) & (z > .5); ds = np.clip(leg * (.55 + .28 * fbm3(P, N, .03, 75) + .12 * n2_), 0, .72) + np.where(arm_, np.clip(.10 + .12 * fbm3(P, N, .035, 76), 0, .28), 0); ds = ds * (1 - .5 * pf) ; al = mixc(al, DUST * .82, ds); rough = mix(rough, .86, ds * .9)
        ao = c['ao']; al = al * (1 - np.outer(np.clip(1 - ao, 0, 1) * .30, [.55, 1, 1.1])); return dict(alb=np.clip(al, .004, .8), rough=np.clip(rough, .12, .95), metal=thick, h=h, ao=ao)
    at.paint(fn); al, n, ao, ro, me = at.finish(); save('skin', al, n, ao, ro, me); print('skin', round(time.time() - t0))
def run(mat, W, fn, name=None, dens=None, **k): ps = [p for p in parts if p.mat == mat]; layout(ps, W, dens=dens); at = Atlas(ps, W, SC, 40, .10); at.paint(fn); save(name or mat, *at.finish(**k)); print(mat, round(time.time() - t0))
def vertex_ao(): # pieces that share a chart get their shadow per vertex instead
    for p in parts:
        if p.name.startswith(('lamellae', 'rivets', 'belt_studs', 'bells', 'boss', 'buckle_lotus', 'armlet_lotus', 'tassels')): n = p.meta.get('n'); n = vnormals(p.V, T3(p)) if n is None else n; a = SC.ao(p.V + n * .0008, n, 64, 2e-4, .06); p.col = p.col * np.clip(.25 + .85 * a, 0, 1)[:, None]; p.meta['vao'] = 1
def small():
    # eye: polar map, rad = .5 (th / 1.75)^.62
    W = 1024; y, x = np.mgrid[0:W, 0:W]; X, Y = (x + .5) / W - .5, .5 - (y + .5) / W; r = np.hypot(X, Y); th = 1.75 * np.clip(r / .5, 0, 1.2) ** (1 / .62); an = np.arctan2(Y, X); ir = .405; q = th / ir; n = lambda a, b, s_, k: samp(tile(s_), a * k, b * k); fib = samp(tile(2.), (an / (2 * np.pi)) * 1024, q * 40 + 9) * .6 + samp(tile(1.2), (an / (2 * np.pi)) * 2048, q * 60) * .5; iris = mixim((.040, .017, .0075), (.105, .047, .017), np.clip(.45 + .30 * fib, 0, 1) * sstep(1.02, .45, q)); iris = mixim(iris, (.15, .070, .022), np.exp(-((q - .50 - .03 * fib) / .09) ** 2) * .45); iris = mixim(iris, (.006, .004, .003), np.clip(sstep(.80, 1.0, q + .02 * fib), 0, 1) * .92); iris = mixim(iris, (.0018, .0015, .0015), sstep(.352, .318, q + .003 * fib)); vein = np.zeros((W, W)); g = np.random.default_rng(8)
    for _ in range(46): a0 = g.choice([0, np.pi]) + g.normal(0, .55); t = np.linspace(1.25, g.uniform(.58, .95), 260); aa = a0 + np.cumsum(g.normal(0, .010, 260)) + .05 * np.sin(t * g.uniform(8, 20)); rr = .5 * (t / 1.75) ** .62; i = ((.5 - rr * np.sin(aa)) * W).astype(int); j = ((.5 + rr * np.cos(aa)) * W).astype(int); ok = (i >= 0) & (i < W) & (j >= 0) & (j < W); vein[i[ok], j[ok]] += g.uniform(.3, 1)
    vein = np.clip(gaussian_filter(vein, 1.1) * 2.2, 0, 1); big = samp(tile(20.), x * 1., y * 1.); scl = np.array([.56, .475, .405]) * (1 + .03 * big)[..., None]; scl = mixim(scl, (.42, .20, .145), np.clip(sstep(.75, 1.45, th) * .55, 0, 1)); scl = mixim(scl, (.42, .085, .060), vein * .38); al = mixim(scl, iris, sstep(1.05, .955, q)); # lids shade the ball
    e = by['eye_L']; e.atlas = e.UV.copy(); by['eye_R'].atlas = by['eye_R'].UV.copy(); ao = np.zeros((W, W)); cnt = 0
    for p in (e, by['eye_R']): t_, b_, _ = raster(p.atlas[T3(p)], 256, 256, 2.); k = t_ >= 0; n_ = vnormals(p.V, T3(p)) if 'n' not in p.meta else p.meta['n']; im = np.zeros(65536, 'f4'); im[k] = whole(('hair',)).ao(lerp_tri(t_[k], b_[k], p.V[T3(p)]) + nz(lerp_tri(t_[k], b_[k], n_[T3(p)])) * .0009, nz(lerp_tri(t_[k], b_[k], n_[T3(p)])), 96, 1e-4, .030); ao += np.asarray(Image.fromarray(gaussian_filter(im.reshape(256, 256), 1.5)).resize((W, W), Image.BICUBIC)); cnt += 1
    ao = np.clip(ao / cnt * 1.25, 0, 1); up = sstep(.02, .30, Y); al = al * (.30 + .70 * ao)[..., None] * (1 - .22 * up)[..., None]; rough = np.where(q < 1.1, .045, .13); nn = np.dstack([np.full((W, W), .5), np.full((W, W), .5), np.ones((W, W))]); save('eye', al, nn, .4 + .6 * ao, rough, np.zeros((W, W)))
    # lashes (left half) and brows (right half)
    L_ = np.array(Image.open(MH + '/eyelashes/eyelashes02/eyelashes02.png').convert('RGBA').resize((1024, 1024), Image.LANCZOS))[..., 3] / 255.; W2 = np.zeros((1024, 2048)); W2[:, :1024] = L_; Bq = np.array(Image.open(MH + '/eyebrows/eyebrow001/eyebrow001.png').convert('RGBA').resize((1024, 1024), Image.LANCZOS))[..., 3] / 255.; W2[:, 1024:] = np.clip(Bq * 1.0, 0, 1); col = np.broadcast_to(np.array([.016, .011, .009]), (1024, 2048, 3)).copy(); col[:, 1024:] = [.030, .019, .0135]; Image.fromarray(np.dstack([srgb8(col), u8(W2)])).save(S + '/tex/lash_col.png')
    for n_, o in (('lashes', 0), ('brows', .5)): p = by[n_]; p.atlas = p.UV * [.5, 1] + [o, 0]
    # mouth
    T = Image.open(MH + '/teeth/teeth_base/teeth.png').convert('RGB').resize((1024, 1024), Image.LANCZOS); T2 = Image.open(MH + '/tongue/tongue01/tongue01_diffuse.png').convert('RGB'); M_ = Image.new('RGB', (2048, 1024)); M_.paste(T, (0, 0)); M_.paste(T2, (1024, 0)); a = unsrgb(np.array(M_)); a[:, :1024] *= [.62, .56, .48]; a[:, 1024:] *= [.55, .42, .42]; Image.fromarray(srgb8(a)).save(S + '/tex/mouth_col.png')
    for n_, o in (('teeth', 0), ('tongue', .5)): p = by[n_]; p.atlas = (p.UV % 1.000001) * [.5, 1] + [o, 0]; n = p.meta['n']; a = whole().ao(p.V + n * .0008, n, 64, 2e-4, .03); p.col = np.repeat(np.clip(a * 1.1, .05, 1)[:, None], 3, 1)
    print('small', round(time.time() - t0))
def mixim(a, b, t): return np.asarray(a) * (1 - t)[..., None] + np.asarray(b) * t[..., None]
if __name__ == '__main__':
    PREV = {p.name: p for p in pickle.load(open(S + '/final.pkl', 'rb'))['parts']} if os.path.exists(S + '/final.pkl') else {}
    if 'skin' in do: run_skin()
    if 'cloth' in do: run('cloth', 4096, paint_cloth, dens=lambda p, c: 1.5 if p.paint == 'hem' else 1.)
    if 'leather' in do: run('leather', 4096, paint_leather, dens=lambda p, c: 1.35 if p.paint in ('vambrace', 'armlet', 'lamella', 'petal') or 'lotus' in p.name or 'boss' in p.name else 1.)
    if 'scarf' in do: run('scarf', 2048, paint_scarf)
    if 'small' in do: small()
    vertex_ao()
    for p in parts + D['far']:
        if p.mat in ('hair', 'braid'): p.atlas = p.UV
        if not hasattr(p, 'atlas'):
            q = PREV.get(p.name); assert q is not None and len(q.V) == len(p.V), p.name + ' needs its atlas painted again'; p.atlas = q.atlas; p.col = q.col if p.mat == 'mouth' else p.col
    pickle.dump(dict(parts=parts, rig=rig, far=D['far']), open(S + '/final.pkl', 'wb')); print('done', round(time.time() - t0))
