"""Vritra's hide: an unrolled half of a 4 m stretch of his body, twice over.      python hide.py [pixels] [preview.png]
U: metres from the middle of the back (0) round his side to the middle of the belly (10.05 at 3.2 m girth), then a strip of bare rock for the ridge plates and boulders.
V: 8 m along him, tail (0) to head. Two 4 m stretches, A and B, different inside but equal at their ends, along the spine and along the belly line,
so A and B can follow each other in any order and lie opposite each other on the two sides of one ring.
Writes $VRITRA_OUT/hide.npz: H height (m, 0 = the 3.2 m cylinder), and the painted maps col nrm arm (arm: AO, roughness, height)."""
import os, sys, math, numpy as np
from numba import njit, prange, set_num_threads
from PIL import Image
set_num_threads(int(os.environ.get('CLAY_THREADS', '3')))
OUT = os.environ.get('VRITRA_OUT', '/tmp/vritra'); os.makedirs(OUT, exist_ok=True); SRC = os.environ.get('VAJRA_TEX_CACHE', '/tmp/vajra-tex-cache')
R0 = 3.2; HALF = math.pi * R0; STRIP = 1.25; WU = HALF + STRIP; WV = 8.; LEN = 4.; ROW = LEN / 6; BELLY = 7.75       # belly: where the scutes begin
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
F = np.float32


def scan(name, kind, n=2048):
    p = f'{OUT}/scan_{name}_{kind}_{n}.npy'
    if os.path.exists(p): return np.load(p)
    im = Image.open(f'{SRC}/{name}/{kind}.' + ('png' if kind == 'hgt' else 'jpg'))
    if kind == 'hgt': a = np.asarray(im, np.float32); a = a if a.ndim == 2 else a[..., 0]; a = np.asarray(Image.fromarray(a).resize((n, n), Image.BOX)); a = (a - a.mean()) / (a.std() + 1e-9)
    else: a = np.asarray(im.convert('RGB').resize((n, n), Image.BOX), np.float32) / 255; a = a ** 2.2
    np.save(p, a.astype(F)); return a.astype(F)


@njit(fastmath=True)
def _h(i, j, s):
    n = (i * 374761393 + j * 668265263 + s * 1274126177) & 0xffffffff; n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff; n = ((n ^ (n >> 15)) * 2246822519) & 0xffffffff
    return ((n ^ (n >> 16)) & 0xffff) / 65535.0
@njit(fastmath=True)
def vn2(x, y, per, s):
    """Value noise, period `per` cells in y."""
    i, j = int(math.floor(x)), int(math.floor(y)); x -= i; y -= j; x = x * x * x * (x * (x * 6 - 15) + 10); y = y * y * y * (y * (y * 6 - 15) + 10); a = j % per; b = (j + 1) % per
    return ((_h(i, a, s) * (1 - x) + _h(i + 1, a, s) * x) * (1 - y) + (_h(i, b, s) * (1 - x) + _h(i + 1, b, s) * x) * y) * 2 - 1
@njit(parallel=True, fastmath=True, cache=True)
def _fbm(nu, nv, du, dv, f, per, octv, seed, ridged, gain, oj, half):
    """fbm on the sheet, f cells per metre; cells are fitted to `per` cells in 8 m; half: the same cells, but repeating every 4 m."""
    r = np.empty((nv, nu), np.float32); fy = per / 8.0
    for j in prange(nv):
        for i in range(nu):
            x, y = (i + .5) * du * f, (j + oj + .5) * dv * fy; a = 0.0; g = 0.5; p = per // 2 if half else per; t = 0.0
            for o in range(octv):
                v = vn2(x + o * 17.3, y, p, seed + o * 31)
                if ridged: v = 1 - 2 * abs(v)
                a += g * v; t += g; x *= 2; y *= 2; p *= 2; g *= gain
            r[j, i] = a / t
    return r


@njit(fastmath=True)
def _cell(c, r, rows, wo, seed):
    """Random numbers of a scale: near the ends of a 4 m stretch, near the spine and the belly line the two stretches share theirs."""
    r = r % (2 * rows); k = r % rows; same = k == 0 or k == rows - 1 or c < 2 or c >= wo - 1
    return c, (k if same else r)


@njit(parallel=True, fastmath=True, cache=True)
def _scales(nu, nv, du, dv, CU, CW, row, rows, wx, wy, O, oj):
    """Staggered rows of scales. CU: column centres (m), CW: half widths. O channels: 0 border distance, 1 along (-1 head .. 1 tail), 2 across (-1..1), 3-6 random, 7 column, 8 row id, 9 distance from centre."""
    nc = len(CU)
    for j in prange(nv):
        for i in range(nu):
            u0, v0 = (i + .5) * du, (j + oj + .5) * dv; u = u0 + wx[j, i]; v = v0 + wy[j, i]
            c0 = int(np.searchsorted(CU, u)); b1 = 1e9; b2 = 1e9; bc = 0; br = 0; bx = 0.0; by = 0.0; b2x = 0.0; b2y = 0.0
            for c in range(max(0, c0 - 3), min(nc, c0 + 3)):
                off = 0.5 * (c % 2); rr = int(math.floor(v / row - off + .5))
                for r in range(rr - 1, rr + 2):
                    cc, rk = _cell(c, r + (c % 2) * 0, rows, nc, 0); jx = (_h(cc, rk, 1) - .5) * .30 * CW[c]; jy = (_h(cc, rk, 2) - .5) * .22 * row; sz = 1 + (_h(cc, rk, 3) - .5) * .22
                    x = (u - CU[c] - jx) / (CW[c] * sz); y = (v - (r + off) * row - jy) / (row * .5 * sz); ax = abs(x); d = math.sqrt(ax * ax * .90 + y * y * .70 + .42 * ax * abs(y))
                    if d < b1: b2 = b1; b2x = bx; b2y = by; b1 = d; bc = c; br = r; bx = x; by = y
                    elif d < b2: b2 = d; b2x = x; b2y = y
            cc, rk = _cell(bc, br, rows, nc, 0); w = CW[bc]
            O[0, j, i] = (b2 - b1) * .5 * min(w, row * .5) * .95; O[1, j, i] = -by; O[2, j, i] = bx; O[3, j, i] = _h(cc, rk, 11); O[4, j, i] = _h(cc, rk, 12); O[5, j, i] = _h(cc, rk, 13); O[6, j, i] = _h(cc, rk, 14); O[7, j, i] = bc; O[8, j, i] = rk; O[9, j, i] = b1


@njit(parallel=True, fastmath=True, cache=True)
def _slab(nu, nv, du, dv, T, tile, O, R, oj):
    """Every scale is a slab cut from another part of the cliff: the scan turned and shifted by the scale's own numbers."""
    n = T.shape[0]; k = T.shape[2]
    for j in prange(nv):
        for i in range(nu):
            a = math.floor(O[3, j, i] * 4) * 1.5707963 + (O[4, j, i] - .5) * .7; ca, sa = math.cos(a), math.sin(a); vc = (O[8, j, i] + .5 * (O[7, j, i] % 2)) * 4.0 / 6.0; x = (i + .5) * du; y = ((j + oj + .5) * dv - vc + 2.0) % 4.0 - 2.0 + vc % 4.0
            x, y = (ca * x - sa * y) / tile + O[5, j, i] * 7.1, (sa * x + ca * y) / tile + O[6, j, i] * 5.3; x = (x - math.floor(x)) * n; y = (y - math.floor(y)) * n; p, q = int(x), int(y); x -= p; y -= q; p %= n; q %= n; p1 = (p + 1) % n; q1 = (q + 1) % n
            for c in range(k): R[j, i, c] = (T[q, p, c] * (1 - x) + T[q, p1, c] * x) * (1 - y) + (T[q1, p, c] * (1 - x) + T[q1, p1, c] * x) * y


@njit(parallel=True, fastmath=True, cache=True)
def _crack(nu, nv, du, dv, size, per, wx, wy, W, seed, oj):
    """Distance (m) to the joints of a broken slab: borders of scattered cells. per cells in 4 m; W < .5 repeats them every 4 m."""
    r = np.empty((nv, nu), np.float32)
    for j in prange(nv):
        for i in range(nu):
            u = ((i + .5) * du + wx[j, i]) / size; v = ((j + oj + .5) * dv + wy[j, i]) * per / 4.0; a = int(math.floor(u)); b = int(math.floor(v)); d1 = 1e9; d2 = 1e9
            for p in range(a - 2, a + 3):
                for q in range(b - 2, b + 3):
                    m = q % per if W[j, i] < .5 else q % (2 * per); x = p + _h(p, m, seed) - u; y = q + _h(p, m, seed + 1) - v; d = math.sqrt(x * x + y * y)
                    if d < d1: d2 = d1; d1 = d
                    elif d < d2: d2 = d
            r[j, i] = (d2 - d1) * .5 * size
    return r


def _sheet(T, nu, nv, du, dv, tile_v, tile_u=None, off=(0, 0), oj=0):
    """A scan laid flat over the whole sheet; tile_v must divide 4 m."""
    n = T.shape[0]; u = ((np.arange(nu) + .5) * du / (tile_u or tile_v) + off[0]) % 1 * n; v = ((np.arange(nv) + oj + .5) * dv / tile_v + off[1]) % 1 * n; a = u.astype(int) % n; b = v.astype(int) % n; x = (u - np.floor(u)).astype(F)[None, :, None]; y = (v - np.floor(v)).astype(F)[:, None, None]; T = T if T.ndim == 3 else T[..., None]; a1 = (a + 1) % n; b1 = (b + 1) % n
    return ((T[b][:, a] * (1 - x) + T[b][:, a1] * x) * (1 - y) + (T[b1][:, a] * (1 - x) + T[b1][:, a1] * x) * y).squeeze()


from scipy.ndimage import gaussian_filter
def blur(A, sig, du, dv):                                              # wraps along him, mirrors at the spine
    return gaussian_filter(A, (sig / dv, sig / du), mode=('wrap', 'nearest'), truncate=2.5)


def build(n=4096, light=False, rows=None):
    """rows (a, b): only this band of the sheet, worked out with a margin so that the blurs agree."""
    if rows is None: return _build(n, 0, n, light)
    g = int(.9 / (WV / n)) + 2; M = _build(n, rows[0] - g, rows[1] - rows[0] + 2 * g, light); return {k: v[g:g + rows[1] - rows[0]] if isinstance(v, np.ndarray) else v for k, v in M.items()}
def _build(n, oj, nv, light):
    sheet = lambda *a, **k: _sheet(*a, **k, oj=oj); nu = n; du, dv = WU / n, WV / n; U = ((np.arange(nu) + .5) * du).astype(F)[None, :]; V = ((np.arange(nv) + oj + .5) * dv).astype(F)[:, None]; vm = V % LEN; fb = lambda f, per, o=4, s=1, r=False, g=.5: _fbm(nu, nv, du, dv, f, per, o, s, r, g, oj, 0)
    # where A and B may differ: away from the seams
    w = ss(.30, .95, np.minimum(vm, LEN - vm)) * ss(.5, 1.1, U) * ss(.25, 1.0, HALF - U); w = np.where(U > HALF, ss(.30, .95, np.minimum(vm, LEN - vm)), w).astype(F)
    def both(f, per4, o=4, s=1, r=False, g=.5):                          # noise that repeats every 4 m at the seams and every 8 m elsewhere
        a = fb(f, per4 * 2, o, s, r, g); c = _fbm(nu, nv, du, dv, f, per4 * 2, o, s, r, g, oj, 1); return c + (a - c) * w
    # ---- pattern
    wx = both(1.1, 4, 3, 5) * .07 + both(6, 24, 2, 9) * .012; wy = both(1.1, 4, 3, 6) * .07 + both(6, 24, 2, 10) * .012
    cu = [0.]; cw = [.50]; x = 0.                                         # columns: broad on the back, narrower on the flank, broad again above the belly
    while True:
        hw = float(np.interp(x, [0, 1.2, 3.5, 6.2, 7.6], [.52, .47, .41, .40, .46])); x += hw * .92
        if x > BELLY - .18: break
        cu.append(x); cw.append(hw)
    cu, cw = np.array(cu), np.array(cw); O = np.empty((10, nv, nu), F); _scales(nu, nv, du, dv, cu, cw, ROW, 6, wx, wy, O, oj)
    e, al, ac, r1, r2, r3, r4 = O[:7]; big = O[7] == 0
    # belly scutes: one broad plate to every row, a seam down the middle only hinted at
    bel = ss(BELLY - .05, BELLY + .05, U + wx * 2.2 + .07 * np.cos(2 * math.pi * V / ROW)); y = (V + wy * .9 - .05 * np.cos((U - BELLY) * 1.3)) / ROW; rk = np.floor(y); fy = (y - rk).astype(F); k4 = (rk.astype(int) % 12); near = np.isin(k4 % 6, (0, 5)); kk = np.where(near | (U > HALF - 1.), k4 % 6, k4); hb = lambda s: ((np.sin(kk * 12.9898 + s * 78.233) * 43758.5453) % 1).astype(F); q1, q2, q3, q4 = hb(1), hb(2), hb(3), hb(4)
    eb = np.minimum(fy, 1 - fy) * ROW * .9; eb = np.minimum(eb, np.maximum(U + wx * 2.2 + .07 * np.cos(2 * math.pi * V / ROW) - BELLY - .02, 0) * .7)
    m = bel.astype(F); e = np.where(m > .5, eb, e); al = np.where(m > .5, 1 - 2 * fy, al); r1, r2, r3, r4 = [np.where(m > .5, b, a) for a, b in ((r1, q1), (r2, q2), (r3, q3), (r4, q4))]; O[0], O[1], O[3], O[4], O[5], O[6] = e, al, r1, r2, r3, r4; row_ = O[7] * 1; O[7] = np.where(m > .5, 0, O[7]); O[8] = np.where(m > .5, kk % 6 + .5, O[8])
    strip = U > HALF + .02
    # ---- relief
    rough_edge = both(7, 28, 4, 21) * .020 + both(2.3, 9, 3, 22) * .030; ee = np.maximum(e + rough_edge * (1 - .6 * m), 0)
    lost = (r4 < .05) & (m < .5) & (O[7] > 1); chip = ss(.50, .62, both(1.6, 6, 4, 31) * .5 + .5 + .18 * (r3 - .5)) * ss(.20, .03, e)                                                                          # scales that fell out, corners that broke off
    grv = ss(.0, .050, ee); lip = ss(0, .16, ee); dome = ss(0, .30, ee)
    thick = np.where(m > .5, .055, .085 + .045 * r2); tail = ss(-1.0, 1.0, al)                                                                                                                                     # tail-ward edge stands proud of the next scale
    h = -.10 + grv * .035 + lip * thick * (.30 + .85 * tail) + dome * .020; h += .05 * np.exp(-((al - .62) / .22) ** 2) * lip * (1 - m) * (.6 + .6 * r1); h = h + (r1 - .5) * .035 * lip + ((r2 - .5) * O[2] * .05 + (r3 - .5) * al * .03) * lip * (1 - m)
    keel = np.exp(-(O[2] / .13) ** 2) * ss(1.0, .55, np.abs(al)) * (.5 + .5 * tail); h += keel * .038 * (1 - m) * ss(1.3, 3.0, U) * (r3 > .25)
    h -= chip * (.030 + .03 * r1) * grv * (1 - .7 * m); h = np.where(lost, h - .075 * lip, h)
    # cracks: fine dark lines that cross scales, and splits that divide some of them
    jx, jy = both(2.6, 10, 4, 41) * .16 + both(14, 56, 2, 42) * .014, both(2.6, 10, 4, 43) * .16 + both(14, 56, 2, 44) * .014; c1 = _crack(nu, nv, du, dv, 1.15, 4, jx, jy, w, 5, oj); c2 = _crack(nu, nv, du, dv, .36, 11, jx * .5, jy * .5, w, 9, oj)
    gap_ = ss(.30, .08, np.abs(w - .5)) * .2; c1 = c1 + gap_; c2 = c2 + gap_; wid = .006 + .010 * (both(1.7, 7, 3, 45) * .5 + .5); crack = np.maximum(ss(1., .25, c1 / wid) * ss(.44, .62, both(.9, 4, 2, 46) * .5 + .5), .8 * ss(1., .25, c2 / wid * 1.5) * (r4 > .72)) * grv * ss(0, .5, .8 + .3 * r1); h -= crack * .034 + ss(.05, 0, c1) * .006 * (crack > 0)
    # bedding planes: thin ledges across each slab, along a direction of its own
    ang = r3 * 6.2832; coord = (np.cos(ang) * U + np.sin(ang) * vm) * (5 + 5 * r4) + both(1.5, 6, 3, 47) * 1.2; st = coord % 1; ledge = ss(0, .12, st) * (1 - st); h += (ledge - .4) * .020 * lip * (r2 > .35) * (1 - .8 * m)
    # the rock itself
    cliff = scan('marble_cliff_05', 'hgt'); R = np.empty((nv, nu, 1), F); _slab(nu, nv, du, dv, cliff[..., None], 2.6, O, R, oj); rock = R[..., 0]; worn = sheet(scan('worn_rock_natural_01', 'hgt'), nu, nv, du, dv, 2.); g = np.where(m > .5, .35, 1.)
    h += np.clip(rock, -2.5, 2.5) * .0115 * lip * g + worn * .0022 * (1 + .5 * g); swell = both(.32, 1.5 and 2, 3, 51) * .07; h += swell * (1 - .5 * m)
    # grit and little scales in the seams
    seam = 1 - ss(.0, .060, ee); pe = scan('ganges_river_pebbles', 'hgt'); ps = sheet(pe, nu, nv, du, dv, 1.); h += seam * (np.clip(ps, -1, 2) * .012 + .010); h = np.where(lost, h + lip * np.clip(ps, -1, 2) * .012, h)
    # rock strip
    flat = sheet(cliff, nu, nv, du, dv, 4., off=(.3, .1)); rs = flat * .030 + both(2, 8, 5, 61) * .03 - crack * .02; c3 = both(1.2, 5, 4, 62) * 3 + V * 0; st2 = (c3 + U * 2.2) % 1; rs += ss(0, .15, st2) * (1 - st2) * .05 - .02; 
    # where he lay still for an age the scales have grown together under bedded stone: whole shelves of it, the old joints only half showing
    k0 = both(.42, 2, 4, 121) + .22 * both(1.9, 8, 3, 122); crust = ss(.13, .24, k0) * ss(.1, .9, U) * (1 - m) * (~strip); by = U * 1.1 + both(.55, 2, 4, 123) * 1.5; by = by + .16 * np.sin(by * 5.1) + .06 * both(3.1, 12, 3, 127); b1_ = by * 1.55 % 1; b2_ = (by * 3.7 + .55 * both(1.7, 7, 3, 124)) % 1; bedh = ss(0, .13, b1_) * (1 - b1_) * .135 + ss(0, .2, b2_) * (1 - b2_) * .030 * ss(-.2, .4, both(1.1, 4, 2, 128)); c3_ = _crack(nu, nv, du, dv, .85, 5, jx * 1.3, jy * 1.3, w, 13, oj) + gap_; cr2 = ss(1., .25, c3_ / (wid * 1.5)) * crust
    hc = -.035 + bedh + flat * .018 + both(1.6, 6, 4, 125) * .045 - .035 * (1 - lip) * (r2 > .4) - cr2 * .05; edge_c = np.exp(-((k0 - .15) / .035) ** 2) * (1 - m) * (~strip); h = h * (1 - crust) + hc * crust - edge_c * .018; crack = np.maximum(crack * (1 - .7 * crust), cr2); seam = seam * (1 - .8 * crust); h = np.where(strip, rs, h).astype(F)
    H = h
    if light: return dict(H=H, du=du, dv=dv)
    # ---- shading maps
    up = np.roll(H, -1, 0); dn = np.roll(H, 1, 0); gv = (up - dn) / (2 * dv); gu = np.empty_like(H); gu[:, 1:-1] = (H[:, 2:] - H[:, :-2]) / (2 * du); gu[:, 0] = gu[:, 1]; gu[:, -1] = gu[:, -2]
    k = int(HALF / du); gu[:, 0] *= 0; gu[:, k - 1:k + 2] = 0
    nz = 1 / np.sqrt(1 + gu * gu + gv * gv); nrm = np.stack([-gu * nz, -gv * nz, nz], -1).astype(F)                                                                                                                 # x along +U, y along +V
    ao = np.ones_like(H)
    for s_, a in ((.018, .9), (.05, 1.0), (.14, .9), (.35, .6)): ao *= np.clip(1 - a * np.clip((blur(H, s_, du, dv) - H) / (s_ * .8 + .008), -.15, .75), 0, 1.05)
    ao = np.clip(ao, .08, 1); cav = np.clip((blur(H, .03, du, dv) - H) / .012, -1, 1); edge = np.clip(-cav, 0, 1); conv = np.clip((H - blur(H, .10, du, dv)) / .03, 0, 1)
    # ---- paint (linear)
    Cc = scan('marble_cliff_05', 'col'); C = np.empty((nv, nu, 3), F); _slab(nu, nv, du, dv, Cc, 2.6, O, C, oj); lum = C @ np.array([.3, .59, .11], F); C = lum[..., None] + (C - lum[..., None]) * .95; C = np.power(np.clip(C, 1e-4, 1), 1.18) * .86
    col = lambda *c: np.array(c, F)[None, None]; mix = lambda a, b, t: a + (b - a) * (t[..., None] if np.ndim(t) == 2 else t)
    bedc = sheet(Cc, nu, nv, du, dv, 2., off=(.1, .35)); bl = bedc @ np.array([.3, .59, .11], F); bedc = bl[..., None] + (bedc - bl[..., None]) * .8; bedc = np.power(np.clip(bedc, 1e-4, 1), 1.15) * .74; bedc = mix(bedc * col(.74, .75, .80), bedc * col(1.10, 1.0, .86), ss(.2, .9, b1_ + .5 * both(.9, 4, 3, 126))); C = mix(C, bedc, crust); r1 = r1 * (1 - crust) + .55 * crust; r4 = np.where(crust > .5, .8, r4)
    tone = np.stack([r1, r2, r3], -1); zone = both(.45, 2, 3, 70) * .5 + .5; C *= (.80 + .30 * r1 + .16 * (zone - .5))[..., None]; C = mix(C, C * col(.96, .80, .62), ss(.35, .75, zone * .8 + .35 * (r2 - .5)) * .60); C = mix(C, C * col(.72, .78, .84), ss(.55, .15, r3 * .5 + zone * .5) * .55); C *= np.where(r4 > .93, .62, 1.)[..., None]
    back = ss(3.4, .6, U + both(.6, 3, 3, 71) * 1.2) * (1 - m); C = mix(C, C * col(.50, .52, .54), back * .85)                                                                                                       # dark, weathered back
    wr = sheet(scan('worn_rock_natural_01', 'col'), nu, nv, du, dv, 2.); lw = wr @ np.array([.3, .59, .11], F); belly = np.stack([lw * 1.02, lw * .96, lw * .84], -1) * (1.25 + .35 * (r1[..., None] - .5)); C = mix(C, belly * .60 + C * .42, m * .9)        # pale, polished belly
    C = mix(C, C * col(1.35, .82, .50), ss(.56, .84, both(.8, 3, 5, 73) * .5 + .5 + .10 * (r2 - .5)) * .40)                                                                                                        # iron
    run = ss(.55, .85, both(3.2, 2, 4, 75) * .5 + .5) * ss(2.0, 4.5, U); C = mix(C, C * col(.55, .56, .55), run * .55)                                                                                            # water stains: streaks down the flank
    calc = ss(.60, .80, both(2.4, 3, 4, 77) * .5 + .5) * ss(4.0, 6.5, U) * (.4 + .6 * ss(.02, .10, ee)); C = mix(C, col(.56, .54, .48) * (.6 + .8 * lum[..., None]), calc * .50)                                       # lime left by the swallowed rivers
    dirt = np.clip(seam + .6 * np.clip(cav, 0, 1), 0, 1); C = mix(C, col(.040, .034, .028) * (.6 + 1.2 * lum[..., None]), dirt * .80); C = mix(C, C * .35, crack * .8); C = mix(C, C * 1.45 + .025, edge * .45 * (1 - dirt)); C = mix(C, C * 1.22 + .02, conv * .25)
    C = np.where(lost[..., None], C * .45, C)
    # lichen: crusts that start at points and grow, pale green-grey and a little rust orange; moss in the seams of the back
    l0 = both(2.0, 8, 5, 81) * .5 + .5; l1 = both(9, 36, 3, 83) * .5 + .5; lz = ss(6.5, 2.0, U) * (1 - m); li = ss(.60, .665, l0 * .72 + l1 * .28 + .07 * lz - .05) * (1 - .8 * dirt); ring = ss(.0, .5, np.sin(l0 * 90) * .5 + .5); C = mix(C, col(.235, .245, .185) * (.66 + .6 * l1[..., None]) * (.85 + .2 * ring[..., None]), li * .62)
    o0 = both(3.4, 14, 4, 85) * .5 + .5; lo = ss(.735, .775, o0 * .75 + l1 * .25 + .03 * lz) * (1 - dirt) * (1 - m); C = mix(C, col(.27, .125, .035) * (.55 + .8 * l1[..., None]), lo * .42)
    b0 = both(5.2, 21, 3, 87) * .5 + .5; C = mix(C, col(.030, .030, .028), ss(.66, .72, b0) * .55 * (1 - m * .7))                                                                                                  # black crust
    mo = ss(.45, .95, back * .8 + .75 * both(1.4, 6, 4, 89)) * np.clip(seam * .9 + ss(.1, .6, cav) * .5, 0, 1); C = mix(C, col(.036, .042, .016) * (.6 + .9 * l1[..., None]), mo * .75)
    C = np.where(strip[..., None], sheet(Cc, nu, nv, du, dv, 4., off=(.3, .1)) * .60 * (1 - .6 * dirt[..., None]) * (.8 + .5 * (both(1.1, 4, 4, 91)[..., None] * .5 + .5)), C); C = np.where(strip[..., None], mix(C, col(.30, .33, .24) * (.7 + .5 * l1[..., None]), li * .6), C)
    rgh = .80 + .10 * (1 - lum * 2).clip(-1, 1) - m * .18 * ss(.02, .15, ee) + .10 * li + .10 * mo + .08 * dirt - .10 * edge - .16 * run; rgh = np.clip(rgh, .35, .98)
    return dict(H=H, du=du, dv=dv, col=np.clip(C, .006, .85).astype(F), nrm=nrm, ao=ao.astype(F), rgh=rgh.astype(F), e=ee.astype(F), seam=seam.astype(F), m=m, lost=lost)


def look(M, out, light=(-.5, -.45, .74), crop=None):
    """Quick relit view of the sheet."""
    C, N, A = M['col'], M['nrm'], M['ao']; l = np.array(light, F); l /= np.linalg.norm(l); d = np.clip(N @ l, 0, 1); h = l + np.array([0, 0, 1]); h /= np.linalg.norm(h); sp = np.clip(N @ h, 0, 1) ** 30 * .12 * (1 - M['rgh']); im = C * (d[..., None] * np.array([3.0, 2.75, 2.35]) + A[..., None] * np.array([.55, .62, .75])) + sp[..., None]; im = im / (1 + im * .35); im = (np.clip(im, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)
    im = np.transpose(im, (1, 0, 2))[:, :, :]; Image.fromarray(im if crop is None else im[crop[0]:crop[1], crop[2]:crop[3]]).save(out)


def full(n=4096, out=None, bands=8):
    """The whole sheet band by band: a 4K sheet would otherwise need 6 GB."""
    out = out or (f'{OUT}/hide' if n >= 4096 else f'{OUT}/hide_{n}'); os.makedirs(out, exist_ok=True); A = {}
    for b in range(bands):
        a, e = n * b // bands, n * (b + 1) // bands; M = build(n, rows=(a, e))
        for k in ('H', 'col', 'nrm', 'ao', 'rgh', 'e', 'seam', 'm'):
            if k not in A: A[k] = np.lib.format.open_memmap(f'{out}/{k}.npy', 'w+', np.float16 if k != 'H' else F, (n, *np.shape(M[k])[1:]))
            A[k][a:e] = M[k]
        M = None; print('band', b + 1, 'of', bands, flush=True)
    for k in A: A[k].flush()
    return out
def load(n=None, keys=('H', 'col', 'nrm', 'ao', 'rgh', 'seam', 'm')):
    d = next(p for p in ([f'{OUT}/hide_{n}'] if n else [f'{OUT}/hide', f'{OUT}/hide_1536']) if os.path.exists(p + '/m.npy')); return {k: np.load(f'{d}/{k}.npy', mmap_mode='r') for k in keys}


if __name__ == '__main__':
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 4096; full(n, out=sys.argv[3] if len(sys.argv) > 3 else None, bands=max(1, n // 512))
    if len(sys.argv) == 3: M = load(None if n >= 4096 else n); k = max(1, n // 2048); look({a: np.asarray(b[::k, ::k], F) for a, b in M.items()}, sys.argv[2])
