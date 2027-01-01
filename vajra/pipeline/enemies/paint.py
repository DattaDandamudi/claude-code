"""What the baked fields look like: dry river clay, ash, jute, sun-rotted cotton, bronze gone green, rust. Everything is a function of place on the sculpt, so charts never show.
Clay is the colour of the riverbed it came from, pale grey to ochre: never skin."""
import importlib, numpy as np
from numba import njit, prange
from clay import F, fbm_arr, ss, vn, rot
A = lambda *c: np.array(c, F)
def nz(P, f, o, s, q=(1, 1, 1)): return .5 + .75 * fbm_arr((P * np.array(q, F)).astype(F), f, o, s).astype(F)
def mix(a, b, t): return a + (b - a) * (t[:, None] if np.ndim(t) else t)
def hsh(i, s): x = np.sin(i.astype(np.float64) * 12.9898 + s * 78.233) * 43758.5453; return (x - np.floor(x)).astype(F)
@njit(parallel=True, fastmath=True, cache=True)
def _craze(P, f, seed, E, I):
    """3-D cells: distance to the nearest wall (in cells), and a number for the cell."""
    for q in prange(len(P)):
        x, y, z = P[q, 0] * f, P[q, 1] * f, P[q, 2] * f; i, j, k = math_floor(x), math_floor(y), math_floor(z); d1 = 9.; d2 = 9.; w = 0.
        for a in range(-1, 2):
            for b in range(-1, 2):
                for c in range(-1, 2):
                    n = ((i + a) * 374761393 + (j + b) * 668265263 + (k + c) * 1440662683 + seed * 1274126177) & 0xffffffff; n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff; n ^= n >> 16; px = (n & 1023) / 1023.; py = ((n >> 10) & 1023) / 1023.; pz = ((n >> 20) & 1023) / 1023.
                    d = ((i + a + px - x) ** 2 + (j + b + py - y) ** 2 + (k + c + pz - z) ** 2) ** .5
                    if d < d1: d2 = d1; d1 = d; w = px
                    elif d < d2: d2 = d
        E[q] = d2 - d1; I[q] = w
@njit(inline='always')
def math_floor(x): i = int(x); return i - 1 if x < i else i
def craze(P, f, seed): E = np.empty(len(P), F); I = np.empty(len(P), F); _craze(P.astype(F), float(f), seed, E, I); return E, I
def bump(P, N, fn, e, amp):
    """Tilt N by the gradient of a height field fn(P) in metres."""
    b = fn(P); g = np.stack([fn(P + np.eye(3, dtype=F)[k] * F(e)) - b for k in range(3)], 1) * F(amp / e); N = N - g + N * (g * N).sum(1, keepdims=True); return N / np.linalg.norm(N, axis=1, keepdims=True)
def paint(n, z):
    m = importlib.import_module(n); M = len(z['P']); out = dict(color=np.zeros((M, 3), F), normal=z['G'].copy(), ao=np.ones(M, F), rough=np.ones(M, F), metal=np.zeros(M, F), emissive=np.zeros((M, 3), F))
    for k, f in ((m.CLAY, clay), (getattr(m, 'STONE', 90), stone), (m.ROPE, rope), (m.BRONZE, bronze), (m.CLOTH, cloth), (m.IRON, iron), (m.LEATHER, leather), *getattr(m, 'PAINTERS', {}).items()):
        j = np.where(z['mat'] == k)[0]
        for a in range(0, len(j), 1500000): q = j[a:a + 1500000]; r = f(m, {x: z[x][q] for x in ('P', 'G', 'depth', 'curv', 'c1', 'c2', 'plate', 'shard', 'o1', 'o2', 'o3', 'o4', 'st', 'own')}); [out[x].__setitem__(q, v) for x, v in r.items()]
    return out
def base(d): o1, o2, o3, o4 = (d[k] for k in ('o1', 'o2', 'o3', 'o4')); return d['P'], d['G'], np.clip(d['G'][:, 1], 0, 1), np.clip(o1 * (.35 + .65 * o2) * (.50 + .50 * o3) * (.75 + .25 * o4), .04, 1), np.clip(1.15 - 1.15 * (o1 * .5 + o2 * .5), 0, 1), d['curv']
def embers(m, d, hue=0.):
    """Heat left in the deepest places, faint. heat(P, depth) is the sculpt's own map of it."""
    P = d['P']; h = m.heat(P, d['depth'], d) * (.45 + .9 * ss(.30, .72, nz(P, 42, 3, 61))) * (.6 + .8 * ss(.35, .7, nz(P, 9, 2, 62))); h = np.clip(h, 0, 1.3)[:, None]; return A(1, .155, .018) * h ** 1.6 * .55 + A(.95, .42, .09) * np.clip(h - .55, 0, 1) ** 2 * 1.2, h[:, 0]
def clay(m, d):
    P, N, up, ao, cav, cu = base(d); k = getattr(m, 'SCALE', 1.); p = P / F(k); big, mid, fine, spk = nz(p, 2.6, 4, 1), nz(p, 13, 4, 2), nz(p, 60, 3, 3), nz(p, 260, 2, 4); pl, sh = d['plate'], d['shard']; r1, r2, r3 = hsh(pl, 1), hsh(pl, 2), hsh(sh, 3); q = pl >= 0
    ash, och, umb, sil = A(.395, .365, .315), A(.345, .262, .172), A(.235, .175, .118), A(.300, .262, .212); t = np.clip(.52 * r1 * q + .30 * big + .30 * mid - .06, 0, 1); c = mix(sil, ash, ss(.30, .75, t)); c = mix(c, och, ss(.52, .80, nz(p, 5, 3, 7) * .6 + .4 * r2 * q + .2 * ~q) * .75); c = mix(c, umb, ss(.60, .85, nz(p, 7, 4, 8) + .18 * (r3 - .5) * q) * .55); c = c * (.84 + .30 * r3 * q + .16 * ~q + .34 * (fine - .5) + .30 * (spk - .5))[:, None]
    sed = nz(p, 9, 3, 9, (1, 6, 1)); c = mix(c, c * A(1.16, 1.06, .90), ss(.5, .75, sed) * .4)                                                            # silt settles in bands
    E, I = craze(p + .0015 * np.stack([nz(p, 90, 2, 71), nz(p, 90, 2, 72), nz(p, 90, 2, 73)], 1), 118, 5); E2, _ = craze(p, 260, 6); area = ss(.40, .62, nz(p, 11, 3, 12) + .10 * r2); cr = ss(.085, .02, E) * area; cr2 = ss(.10, .03, E2) * ss(.52, .70, nz(p, 17, 3, 13)) * .6; c *= (1 - .55 * cr - .30 * cr2)[:, None]                                                                     # the finest drying cracks
    rim = ss(.0055 * k, .0008 * k, np.minimum(d['c1'], d['c2'] * 1.4)) * ss(.004 * k, .0005 * k, d['depth']) * q; c = mix(c, A(.50, .455, .385), rim * .42 * ss(.3, .6, fine)); ed = ss(.08, .50, cu + .25 * (fine - .5)); c = mix(c, c * 1.30 + .02, ed * .55)                              # pale broken rims
    salt = ss(.62, .76, nz(p, 6, 4, 14) + .16 * (fine - .5)) * ss(.4, .9, d['o2']); c = mix(c, A(.56, .53, .48), salt * .48)                                        # salts that the last water brought up
    dust = ss(.35, .95, up) * (.4 + .6 * ss(.3, .65, mid)) * ss(.2, .8, d['o3']); c = mix(c, A(.43, .385, .31), dust * .45)
    dp = d['depth'] / k; deep = ss(.0012, .0075, dp); c = mix(c, c * A(.30, .235, .175), np.maximum(deep, ss(.25, .8, cav) * .55)); inner = ss(.012, .022, dp); c = mix(c, A(.060, .046, .036) * (.7 + .6 * mid)[:, None], inner * .85)                                                 # inside: fired dark, sooted
    em, h = embers(m, d); soot = ss(.02, .35, h); c = mix(c, c * .35, soot * .6); extra = getattr(m, 'stain', None); c = extra(P, N, c, d) if extra else c
    rg = .90 + .07 * (fine - .5) + .05 * cr - .07 * ed + .05 * dust - .10 * inner; H = lambda a: nz(a / F(k), 190, 3, 21) * .00042 * k + nz(a / F(k), 620, 1, 22) * .00010 * k; G = bump(P, N, H, .0009 * k, 1.)
    def cf(a): b = a / F(k); return (-ss(.16, .0, craze(b + .0015 * np.stack([nz(b, 90, 2, 71), nz(b, 90, 2, 72), nz(b, 90, 2, 73)], 1), 118, 5)[0]) * .00050 * k).astype(F)
    G2 = bump(P, G, cf, .0006 * k, 1.); G = mix(G, G2, area * .9); G /= np.linalg.norm(G, axis=1, keepdims=True); return dict(color=np.clip(c, .012, .75), normal=G, ao=ao * (1 - .35 * cr), rough=np.clip(rg, .55, 1), emissive=em)
def stone(m, d):
    """River stones: water-worn, each its own colour."""
    P, N, up, ao, cav, cu = base(d); k = getattr(m, 'SCALE', 1.); p = P / F(k); fine, mid, spk = nz(p, 50, 3, 3), nz(p, 11, 4, 2), nz(p, 300, 2, 4); i = d['shard']; r1, r2, r3 = hsh(i, 11), hsh(i, 12), hsh(i, 13); pal = A((.155, .160, .165), (.235, .220, .200), (.200, .135, .105), (.110, .118, .112), (.300, .285, .255), (.175, .165, .190)); c = pal[(r1 * 5.99).astype(int)] * (.85 + .3 * r2)[:, None]; ax = np.stack([np.sin(r2 * 6.28), r3 * 2 - 1, np.cos(r2 * 6.28)], 1); s = (p * ax).sum(1); vein = ss(.035, .0, np.abs(np.mod(s * (14 + 30 * r3) + .5 * mid + r1, 1) - .5)) * (r3 > .55); c = mix(c, A(.46, .45, .42), vein * .7); c *= (1 + .5 * (fine - .5) + .7 * (spk - .5))[:, None]
    mud_ = np.maximum(ss(.35, .75, cav + .35 * (mid - .5)), ss(.5, .95, up) * ss(.35, .7, mid) * .7); c = mix(c, A(.34, .285, .215) * (.8 + .4 * fine)[:, None], mud_ * .85); ed = ss(.15, .6, cu) * .35; c = mix(c, c * 1.35 + .02, ed); return dict(color=np.clip(c, .012, .7), normal=bump(P, N, lambda a: nz(a / F(k), 140, 3, 23) * .00030 * k, .0009 * k, 1.), ao=ao, rough=np.clip(.62 + .30 * mud_ + .14 * (fine - .5) + .1 * (spk - .5), .4, 1))
def rope(m, d):
    P, N, up, ao, cav, cu = base(d); k = getattr(m, 'SCALE', 1.); p = P / F(k); mid, fine, fib = nz(p, 20, 3, 2), nz(p, 120, 3, 3), nz(p, 420, 2, 4); c = mix(A(.335, .252, .155), A(.420, .360, .262), ss(.35, .7, mid)) * (.72 + .65 * (fine - .5) + .55 * (fib - .5) + .18)[:, None]; c = mix(c, c * A(.33, .27, .20), ss(.18, .70, cav)); c = mix(c, A(.40, .345, .26), ss(.4, .95, up) * .35); return dict(color=np.clip(c, .012, .7), normal=bump(P, N, lambda a: nz(a / F(k), 330, 2, 24) * .00042 * k, .0007 * k, 1.), ao=ao, rough=np.full(len(P), .93, F))
def bronze(m, d):
    P, N, up, ao, cav, cu = base(d); k = getattr(m, 'SCALE', 1.); p = P / F(k); big, mid, fine, spk = nz(p, 8, 4, 31), nz(p, 30, 4, 32), nz(p, 110, 3, 33), nz(p, 320, 2, 34); ed = ss(.10, .55, cu + .2 * (fine - .5)); ver = np.clip(ss(.40, .62, .55 * big + .45 * mid + .30 * (cav - .2)) - ed * .8, 0, 1); brn = A(.215, .120, .052) * (.55 + .9 * mid)[:, None]; met = mix(brn, A(.60, .385, .165), ed * .85); g = mix(A(.085, .195, .150), A(.235, .355, .290), ss(.35, .7, fine)); c = mix(met, g, ver * .92); dirt = ss(.45, .9, cav + .3 * (mid - .5)); c = mix(c, A(.16, .12, .08), dirt * .7); dust = ss(.4, .95, up) * ss(.35, .7, mid); c = mix(c, A(.40, .35, .275), dust * .40)
    cov = np.clip(np.maximum.reduce([ver, dirt * .9, dust * .6]), 0, 1); return dict(color=np.clip(c, .012, .8), normal=bump(P, N, lambda a: nz(a / F(k), 120, 3, 35) * .00045 * k + nz(a / F(k), 400, 2, 36) * .00016 * k, .0008 * k, 1.), ao=ao, rough=np.clip(.44 + .48 * cov + .25 * (fine - .5) - .12 * ed, .25, 1), metal=np.clip(1 - 1.15 * cov, 0, 1))
def iron(m, d):
    P, N, up, ao, cav, cu = base(d); k = getattr(m, 'SCALE', 1.); p = P / F(k); big, mid, fine, spk = nz(p, 9, 4, 41), nz(p, 34, 4, 42), nz(p, 130, 3, 43), nz(p, 380, 2, 44); ed = ss(.08, .5, cu + .15 * (fine - .5)); edge = m.keen(P) if hasattr(m, 'keen') else 0 * mid; bare = np.clip(ss(.50, .72, 1 - (.55 * big + .45 * mid)) * .55 + edge * .9 + ed * .5, 0, 1); rust = mix(A(.115, .048, .020), A(.290, .118, .038), ss(.30, .72, mid * .5 + fine * .5)); rust = mix(rust, A(.050, .034, .027), ss(.55, .75, big) * .6); c = mix(rust, A(.30, .285, .265) * (.7 + .5 * fine)[:, None], bare); scr = ss(.93, .99, 1 - np.abs(nz(p, 30, 2, 45, (3, 1, 18)) - .5) * 2) * bare; c = mix(c, c * 1.5, scr * .6); c = mix(c, A(.36, .30, .225), ss(.66, .85, nz(p, 15, 3, 46)) * .5); pit = lambda a: (nz(a / F(k), 95, 3, 47) * .00070 + nz(a / F(k), 300, 2, 48) * .00030) * k
    return dict(color=np.clip(c, .012, .7), normal=bump(P, N, pit, .0008 * k, 1.), ao=ao, rough=np.clip(.90 - .48 * bare + .2 * (fine - .5), .25, 1), metal=np.clip(bare * 1.1 - .05, 0, 1))
def leather(m, d):
    P, N, up, ao, cav, cu = base(d); k = getattr(m, 'SCALE', 1.); p = P / F(k); mid, fine = nz(p, 26, 4, 51), nz(p, 160, 3, 52); E, I = craze(p, 210, 9); c = mix(A(.085, .052, .034), A(.185, .125, .082), ss(.35, .7, mid)) * (.8 + .4 * fine)[:, None]; c = mix(c, A(.30, .235, .165), ss(.1, .5, cu) * .5); c *= (1 - .35 * ss(.12, .03, E))[:, None]; return dict(color=np.clip(c, .012, .7), normal=bump(P, N, lambda a: -ss(.2, 0, craze(a / F(k), 210, 9)[0]).astype(F) * .00035 * k, .0006 * k, 1.), ao=ao, rough=np.clip(.72 + .2 * (fine - .5), .4, 1))
def cloth(m, d):
    """Hand-spun cotton: threads from the sheet's own flat coordinates, dirt and wear from where it hangs."""
    P, N, up, ao, cav, cu = base(d); k = getattr(m, 'SCALE', 1.); s, t = d['st'][:, 0] / k, d['st'][:, 1] / k; p = np.stack([s, t, d['own'] * 3.1], 1).astype(F); big, mid, fine = nz(p, 5, 4, 81), nz(p, 19, 4, 82), nz(p, 90, 3, 83); th = 1 / getattr(m, 'THREAD', .00235); sl = nz(p, 60, 2, 84, (1, .04, 1)), nz(p, 60, 2, 85, (.04, 1, 1)); wa = np.abs(np.sin((s * th + .25 * mid) * np.pi)) * (.55 + .9 * sl[0]); we = np.abs(np.sin((t * th + .25 * mid) * np.pi)) * (.55 + .9 * sl[1]); ck = np.where((np.floor(s * th + .25 * mid) + np.floor(t * th + .25 * mid)) % 2 == 0, wa, we); nb = d['c1'] / k
    c = mix(A(.455, .390, .290), A(.545, .500, .415), ss(.35, .7, big)); c = mix(c, A(.300, .215, .135), ss(.48, .74, mid * .6 + .4 * nz(p, 8, 3, 86)) * .60); low = m.hem_dirt(P, d['own']) if hasattr(m, 'hem_dirt') else 0 * s; c = mix(c, A(.235, .170, .110), np.clip(low + .45 * (mid - .5), 0, 1) * .75)                       # mud climbs from the hem
    b = m.border(s, t, d['own'], d['st']) if hasattr(m, 'border') else 0 * s; c = mix(c, A(.265, .088, .052) * (.8 + .5 * fine)[:, None], b * (.50 + .35 * ss(.3, .6, mid)))                                                                                     # a madder border, nearly gone
    c *= (.70 + .42 * ck + .30 * (fine - .5))[:, None]; fr = ss(.011, .001, nb); c = mix(c, c * A(.62, .55, .46), fr * .6); c = mix(c, c * A(.42, .36, .30), ss(.15, .8, -cu) * .6); c = mix(c, c * 1.18 + .01, ss(.1, .7, cu) * .5)
    e = .2 / th; ht = lambda a, b_: np.where((np.floor(a * th + .25 * mid) + np.floor(b_ * th + .25 * mid)) % 2 == 0, np.abs(np.sin((a * th + .25 * mid) * np.pi)) * (.55 + .9 * sl[0]), np.abs(np.sin((b_ * th + .25 * mid) * np.pi)) * (.55 + .9 * sl[1])); g1, g2 = (ht(s + e, t) - ht(s - e, t)) * .28, (ht(s, t + e) - ht(s, t - e)) * .28; T = np.cross(N, A(0, 0, 1)); T = np.where(np.linalg.norm(T, axis=1, keepdims=True) < .2, np.cross(N, A(0, 1, 0)), T); T /= np.linalg.norm(T, axis=1, keepdims=True); B = np.cross(N, T); G = N - T * g1[:, None] - B * g2[:, None]; G /= np.linalg.norm(G, axis=1, keepdims=True)
    return dict(color=np.clip(c, .012, .75), normal=G.astype(F), ao=np.clip(ao * (.75 + .25 * ck), 0, 1), rough=np.clip(.94 - .04 * ck, 0, 1).astype(F))
