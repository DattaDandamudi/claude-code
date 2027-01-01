"""Vritra's hide: one image covers half the girth (u: spine -> belly keel, mirrored) by the same length along him (v, periodic), 10.053 m square at girth radius 3.2 m.
  python3 bake_body.py [size=2048] [preview]     writes ../tex/vritra_body_{col,nrm,arm}.ktx2    arm = AO, roughness, height (0..1 = -0.05..0.45 m)
Rock detail comes from the CC0 scan marble_cliff_05 (Poly Haven) already fetched by pipeline/textures/fetch.py: every scale is cut from its own random patch of that cliff."""
import sys, os, subprocess
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, '../../../../../pipeline/textures'))
from tex import *
from fetch import CACHE
from encode import encode
n = int(sys.argv[1]) if len(sys.argv) > 1 else 2048; W_M = np.pi * 3.2; px = W_M / n
OUT = os.environ.get('VRITRA_OUT', '/tmp/vritra_bake'); os.makedirs(OUT, exist_ok=True); DST = os.path.join(HERE, '../tex'); os.makedirs(DST, exist_ok=True)
u, v = grid(n); U = u * W_M; V = v * W_M  # metres from the spine, metres towards the tail

src = os.path.join(CACHE, 'marble_cliff_05') + '/'; m = 1024
RC = oklab(rgb(src + 'col.jpg', m)); RC = RC - blur(RC, 60); RH = norm01(gray(src + 'hgt.png', m)); RH = RH - blur(RH, 90)
ROCK = 4.6  # metres the scan spans here
def rock(img, x, y, i, r):  # bilinear, each id its own patch and mirror image
    q = r[i]; a = (x * np.where(q[..., 2] > .5, 1, -1) / ROCK + q[..., 0]) * m; b = (y * np.where(q[..., 3] > .5, 1, -1) / ROCK + q[..., 1]) * m
    i0 = np.floor(a).astype(int); j0 = np.floor(b).astype(int); fa = a - i0; fb = b - j0; g = lambda di, dj: img[(j0 + dj) % m, (i0 + di) % m]
    if img.ndim == 3: fa = fa[..., None]; fb = fb[..., None]
    return ((g(0, 0) * (1 - fa) + g(1, 0) * fa) * (1 - fb) + (g(0, 1) * (1 - fa) + g(1, 1) * fa) * fb).astype(F)

best = np.full((n, n), -9., F); E = np.zeros((n, n), F); ID = np.zeros((n, n), np.int32); LX = np.zeros((n, n), F); LY = np.zeros((n, n), F); KIND = np.zeros((n, n), np.int8)
def put(h, e, ident, x, y, kind):
    global best
    k = (e > 0) & (h > best); best[k] = h[k]; E[k] = e[k]; ID[k] = ident[k]; LX[k] = x[k]; LY[k] = y[k]; KIND[k] = kind
rg = np.random.default_rng(32); wob = noise(n, 71, 2.2, 6, 160) * .010; wob2 = noise(n, 72, 2.2, 6, 160) * .010
VENT = 7.75  # belly plates start here

# ---- flank scales: staggered lanceolate plates, large along the spine, smaller low on the flank
ny = 24; ch = W_M / ny; edges = np.concatenate([[0.0], np.cumsum(np.linspace(.66, .46, 15))]); edges = edges / edges[-1] * (VENT + .45); nx = len(edges) - 1; cw = np.diff(edges); mid = (edges[:-1] + edges[1:]) / 2
R = {k: rg.normal(0, s, (ny, nx + 2)) for k, s in dict(x=.035, y=.05, s=.045, l=.16, r=.06, t=.10).items()}; lost = rg.random((ny, nx + 2)); chipw = rg.random((ny, nx + 2)) ** 3
col0 = np.clip(np.searchsorted(edges, U.ravel()).reshape(n, n) - 1, 0, nx - 1)
for dr in (-2, -1, 0, 1):
    ry = np.floor(V / ch).astype(int) + dr; row = ry % ny; odd = (ry % 2)
    for dc in (-1, 0, 1, 2):
        c = np.clip(col0 + dc, 0, nx); cx = np.where(odd == 1, mid[np.minimum(c, nx - 1)], edges[c]); w = cw[np.minimum(c, nx - 1)]
        x = (U - cx + wob) / w - R['x'][row, c]; y = (V + wob2) / ch - (ry + .5 + R['y'][row, c]); a = R['r'][row, c]; x, y = x + a * y * .5, y - a * x * .5; s = 1 + R['s'][row, c]
        x = x / (.62 * s); y = y / (1.20 * s); t = np.abs(y); wid = np.where(y > 0, np.maximum(0, 1 - t ** 1.9) ** .66, np.sqrt(np.maximum(0, 1 - t ** 3)))
        e = np.minimum((wid - np.abs(x)) * .62 * w, (1 - t) * 1.2 * ch) - chipw[row, c] * .09 * np.maximum(0, y) * np.abs(noise_c := np.sin(x * 9 + row) * .5 + .5)
        big = w / .55; keel = np.exp(-(x / .10) ** 2) * smooth(-.8, .2, y) * smooth(1.02, .6, y)
        h = big * (.020 + .098 * (.5 + .5 * y) + .014 * R['l'][row, c] + .040 * (1 - x * x) * (1 - .3 * y) + .013 * keel + .040 * R['t'][row, c] * x) - .034 * np.exp(-np.maximum(e, 0) / .018)
        h = np.where(lost[row, c] < .035, h * .3 - .02, h); put(np.where(U < VENT + .50 + .12 * np.sin(row * 2.4 + 1), h, -9), np.where(e > 0, e, 0), row * (nx + 2) + c, x, y, 1)
nf = ny * (nx + 2)
# ---- belly plates: broad bars, one per 0.63 m, worn smooth
nb = 16; cb = W_M / nb; rb = rg.random((nb, 4))
for dr in (-1, 0, 1):
    ry = np.floor((V + wob2) / cb).astype(int) + dr; row = ry % nb; arc = .22 * np.clip((VENT + .55 - U) / 1.2, 0, 1) ** 2
    y = ((V + wob2) / cb - (ry + .5) + arc) / .78; left = VENT + .02 + .22 * np.abs(y) ** 3 + (rb[row, 0] - .5) * .24
    e = np.minimum(U + wob * 2 - left, (1 - np.abs(y)) * .78 * cb); h = .062 + .085 * (.5 + .5 * y) + .012 * (rb[row, 1] - .5) - .036 * np.exp(-np.maximum(e, 0) / .022)
    put(h, np.where(e > 0, e, 0), nf + row, (U - 9) / 1.2, y, 2)
# ---- spine: a crest of keeled plates, a worn mountain ridge
nd = 12; cd = W_M / nd; rd = rg.random((nd, 6))
for dr in (-1, 0, 1):
    ry = np.floor((V + wob2) / cd).astype(int) + dr; row = ry % nd; s = .82 + .42 * rd[row, 0]; y = ((V + wob2) / cd - (ry + .5)) / (.74 * s); hw = .50 * s; x = (U + wob * .6) / hw
    wid = np.where(y > 0, np.maximum(0, 1 - np.abs(y) ** 1.6) ** .8, np.sqrt(np.maximum(0, 1 - np.abs(y) ** 2.6))); e = np.minimum((wid - x) * hw, (1 - np.abs(y)) * .7 * cd)
    brk = np.where(rd[row, 1] < .25, smooth(.55, .35, y + .15 * np.sin(U * 14 + row)), 1.)
    h = .07 + s * (.05 + .30 * np.maximum(0, 1 - x) ** 1.35 * smooth(-1.0, .55, y) * brk) - .04 * np.exp(-np.maximum(e, 0) / .02)
    put(h, np.where(e > 0, e, 0), nf + nb + row, x, y, 3)
best = np.where(best < -1, -.02, best); print('layout', best.min(), best.max(), np.bincount(KIND.ravel()))

# ---- stone
N = ID.max() + 1; rr = rg.random((N, 8)).astype(F); rh = rock(RH, U, V, ID, rr); rc = rock(RC, U, V, ID, rr)
cdist, cid, _ = worley(n, 26, 91, warp=(noise(n, 92, 3.4, 4, 300) * .012, noise(n, 93, 3.4, 4, 300) * .012)); kp = smooth(.55, .9, rr[ID, 4] + noise(n, 94, 2.4, 2, 12) * .15); crack = smooth(.05 * kp + .001, .0, cdist[..., 1] - cdist[..., 0]) * kp
chip = smooth(.055, .012, E + noise(n, 95, 1.9, 8, 300) * .012) * (rr[ID, 5] > .25) * (KIND != 2); gro = np.sin(E * 95 + noise(n, 96, 2.4, 3, 60)) * smooth(0, .03, E) * smooth(.20, .06, E) * (KIND == 1)
pit = noise(n, 97, 1.3, 30, 900); belly = (KIND == 2).astype(F)
h = best + rh * mix(.050, .016, belly) - crack * .022 - chip * .014 + gro * .0016 + pit * .0009
a = ao(h, W_M, .55, 1.55, 8, 7) * np.maximum(ao(h, W_M, .12, 1.1, 8, 5), .02) ** .6; cav = sat01(1.25 - a * 1.4)
print('stone')
dorsal = smooth(4.8, .2, U); L = lambda c: oklab(hexc(c)[None])[0]
base = mix(L('#5d564c'), L('#3b3733'), dorsal * .9); base = mix(base, L('#7b7060'), smooth(4.5, 7.7, U) * .75); base = mix(base, L('#a3937a'), belly)
c = base + np.stack([(rr[ID, 6] - .5) * .10, (rr[ID, 7] - .5) * .004, (rr[ID, 6] - .5) * .010], -1) + rc * np.array([1.05, .45, .55], F) * mix(1., .75, belly)[..., None]
c[..., 0] += .045 * gro * 0 + .02 * noise(n, 98, 2.6, 1, 30) - .10 * chip * (rh < 0) + .05 * chip
rim = smooth(.045, .006, E) * (KIND != 2) * smooth(-.6, .3, LY); keelm = np.exp(-(LX / .12) ** 2) * smooth(-.7, .3, LY) * (KIND == 1)
c = mix(c, L('#aea48f'), sat01(rim * .55 + keelm * .10 + chip * .25))
dust = sat01(smooth(.30, .85, cav) * .9 + smooth(.4, 1.8, noise(n, 99, 2.0, 1, 40) + pit * .2) * .45 + smooth(.2, -1., LY) * .35 * (KIND == 1)); c = mix(c, L('#97805f') + rc * .5, dust * .55)
salt = smooth(1.0, 2.3, noise(n, 101, 2.0, 2, 160) + cav * 1.3 - .6) * smooth(.2, .7, cav + .25); c = mix(c, L('#c9c0ad'), salt * .34)  # mineral bloom: rivers dried on him
c = mix(c, L('#17120e'), sat01(crack * .9 + smooth(.72, 1., cav) * .8)); c[..., 0] = np.clip(c[..., 0], .08, .93); col = unlab(c)
r = np.clip(.56 + .30 * dust + .12 * salt - .20 * keelm * (1 - dust) - .10 * belly + .10 * crack + .05 * rc[..., 0] * -6 + .02 * pit, .30, .98)
nr = normal(blur(h, .55 * n / 2048), W_M, .9); A = arm(a, r, sat01((blur(h, 1.5 * n / 2048) + .05) / .5))
for k, im in dict(col=col, nrm=enc(nr), arm=A).items():
    p = f'{OUT}/vritra_body_{k}.png'; save(p, im)
# a quick relit look at the sheet
Ld = np.array([-.55, .45, .70], F); Ld /= np.linalg.norm(Ld); sh = np.clip(nr @ Ld, 0, 1); lit = s2l(col) * (sh[..., None] * np.array([2.6, 2.3, 2.0]) + a[..., None] * np.array([.35, .4, .5])); Image.fromarray((l2s(np.clip(lit / (1 + lit * .35), 0, 1)) * 255).astype(np.uint8)).resize((1024, 1024), Image.LANCZOS).save(f'{OUT}/look.png')
if 'preview' not in sys.argv:
    E_ = lambda q: ['--encode', 'basis-lz', '--clevel', '1', '--qlevel', str(q)]
    for k, q in dict(col=200, nrm=230, arm=160).items(): encode(f'{OUT}/vritra_body_{k}.png', f'{DST}/vritra_body_{k}.ktx2', k, E_(q)); print(k, os.path.getsize(f'{DST}/vritra_body_{k}.ktx2') / 1e6)
