"""One function per material: returns {'col': sRGB, 'nrm': unit OpenGL normals, 'arm': AO/roughness/metal}. Colours follow docs/ART.md.
Scan recipes start from CC0 photogrammetry (fetch.py); the others are built from height fields in metres."""
import os
from tex import *
from fetch import CACHE
R = {}
def recipe(size, tile):
    def d(f): R[f.__name__] = (f, size, tile); return f
    return d

def scan(id_, n, target, contrast=1., sat=1., flatten=.5, sigma=.12, rough=(1., 0.), nk=1., fix=None, turn=False):
    p = os.path.join(CACHE, id_) + '/'
    c = rgb(p + 'col.jpg', n)
    if fix: c = fix(c)
    nm = nsize(dec(rgb(p + 'nrm.jpg')), n)
    if turn: c = np.rot90(c); nm = np.rot90(nm); nm = np.stack([-nm[..., 1], nm[..., 0], nm[..., 2]], -1)  # quarter turn, counter-clockwise
    if nk != 1: nm = nscale(nm, nk)
    if os.path.exists(p + 'arm.jpg'): a = rgb(p + 'arm.jpg', n)
    else: a = arm(gray(p + 'ao.jpg', n), gray(p + 'rgh.jpg', n), 0)
    if turn: a = np.rot90(a)
    a = a.copy(); a[..., 1] = np.clip(a[..., 1] * rough[0] + rough[1], .05, 1); a[..., 2] = 0; a[..., 0] = sat01(a[..., 0] / np.percentile(a[::4, ::4, 0], 95)) ** .85
    h = gray(p + ('hgt.png' if os.path.exists(p + 'hgt.png') else 'hgt.jpg'), n)
    if turn: h = np.rot90(h)
    return dict(col=grade(c, target, contrast, sat, flatten, sigma), nrm=nm, arm=a), norm01(h)
def tint(o, target, m):
    """Pull the colour of o towards a hex colour by mask m, keeping its texture."""
    L = oklab(o['col']); t = oklab(hexc(target)[None])[0]; d = L - blur(L, 6 * L.shape[0] / 2048); o['col'] = unlab(mix(L, t + d, sat01(m))); return o
def shade(o, m, k):
    """Multiply linear albedo by k where m."""
    o['col'] = l2s(s2l(o['col']) * (1 + (k - 1) * sat01(m))[..., None]); return o

# ================================================================= stone
@recipe(4096, 2.0)
def sandstone_buff(n, tile):
    def fix(c):  # the scan has bright yellow lichen dots that would give the repeat away
        L = oklab(c); dev = np.hypot(*(L[..., 1:] - L[..., 1:].mean((0, 1))).transpose(2, 0, 1)); m = sat01(blur(smooth(.036, .06, dev), 7) * 3)
        base = blur(L * (1 - m)[..., None], 24) / np.maximum(blur(1 - m, 24), .02)[..., None]
        L[..., 1:] = mix(L[..., 1:], base[..., 1:], m); L[..., 0] = mix(L[..., 0], base[..., 0] + (L[..., 0] - blur(L[..., 0], 9)) * .8, m); return unlab(L)
    o, h = scan('worn_rock_natural_01', n, '#a48e69', 1.12, .95, .55, .1, (.95, .05), 1., fix)
    u, v = grid(n); w = noise(n, 11, 3, 1, 10, .6, 1.6) * .03  # cross-bedding: thin iron-rich laminae, as in Vindhyan and Kutch sandstone
    lam = norm01(np.sin(2 * np.pi * (v + w) * 7) * .5 + np.sin(2 * np.pi * (v + w * 1.7) * 19 + 1) * .35 + noise(n, 12, 1.2, 8, 260, 1.2, .12) * .5)
    patch = smooth(-.4, 1.2, noise(n, 13, 3, 1, 6))
    tint(o, '#a47a52', smooth(.62, .95, lam) * patch * .30); tint(o, '#c9b693', smooth(.4, .1, lam) * (1 - patch) * .3)
    return o

@recipe(2048, 2.4)
def sandstone_red(n, tile):
    o, h = scan('sandstone_cracks', n, '#94614b', .88, .55, .45, .12, (.95, .02), .42)
    sp = noise(n, 21, 1.6, 6, 70); big = noise(n, 22, 3, 1, 7)  # cream reduction spots and bleached streaks of Mathura and Sikri stone
    tint(o, '#c0a189', smooth(.9, 2.6, sp * .8 + big * .7) * .55); tint(o, '#7b4a3a', smooth(.2, 2., -big + noise(n, 23, 2, 2, 30) * .4) * .55); tint(o, '#ab7a5c', smooth(.5, 2, noise(n, 27, 1.6, 4, 200, 1.5, .2)) * .3)
    worn = smooth(-.9, .9, noise(n, 28, 2.6, 1, 9)); ch = np.maximum(blur(strokes(n, 6500, 29, (.012, .030), (3, 5), (1.0, 1.35), .15, (.35, 1)), 1.2), 0)  # point-chisel dressing, rubbed away in places
    o['nrm'] = nadd(o['nrm'], -ch * worn * .0019 + noise(n, 30, 1.6, 8, 300) * .00016, tile); shade(o, ch * worn * .22, .8)
    d, i, _ = worley(n, 230, 24, warp=(noise(n, 25, 1, 40, 400) * .0008,) * 2)
    return shade(o, smooth(.25, .1, d[..., 0]) * (rand_per(i[..., 0], 26) > .72) * .6, .7)

@recipe(2048, 3.0)
def sandstone_blocks(n, tile):
    o, h = scan('large_sandstone_blocks_01', n, '#a68c6e', .82, .55, .3, .16, (.95, .04), .8)
    L = oklab(o['col']); hi = smooth(.03, .10, L[..., 0] - blur(L[..., 0], 22)); dk = smooth(.02, -.10, L[..., 0] - L[..., 0].mean()); L[..., 1] = np.maximum(L[..., 1], .009 + .006 * dk); L[..., 2] *= 1 - .35 * dk; L[..., 0] -= hi * .035  # tame lichen dots, kill the green
    o['col'] = unlab(L); u, v = grid(n)
    tint(o, '#a07a55', smooth(.2, 1.6, noise(n, 31, 2.6, 1, 14)) * .28)
    return o

@recipe(4096, 2.0)
def granite_dark(n, tile):
    o, h = scan('seaside_rock', n, '#5b5957', 1.15, .8, .6, .1, (.8, .02), .85)
    m = 2048; d, i, _ = worley(m, 300, 41, warp=(noise(m, 42, 1, 60, 500) * .0009, noise(m, 43, 1, 60, 500) * .0009))  # 3.3 mm crystals on a 1 m patch, repeated twice
    kind = rand_per(i[..., 0], 44); edge = smooth(.0, .22, d[..., 1] - d[..., 0]); val = rand_per(i[..., 0], 45)
    f = lambda a: np.tile(a, (2, 2))
    big = noise(n, 46, 2.4, 2, 24)
    feld = f(edge * (kind > .70)) * smooth(-1.6, .6, big + .3); pink = f(edge * (kind > .955)); mica = f(edge * (kind < .17)); val = f(val)
    tint(o, '#8f8b85', feld * (.25 + .5 * val)); tint(o, '#8d6f62', pink * .55); shade(o, mica, .42)
    o['arm'][..., 1] = sat01(o['arm'][..., 1] - .30 * mica * (.4 + .6 * val) - .10 * feld)
    o['nrm'] = nadd(o['nrm'], val * f(edge) * .00012, tile)
    return shade(o, smooth(.4, 2, big), .82)

@recipe(2048, 1.8)
def schist_carved(n, tile):
    o, h = scan('quarry_wall', n, '#5b5e57', .95, .5, .5, .12, (.72, .0), .9)
    L = oklab(o['col']); L[..., 1] = L[..., 1] * .5 - .002; o['col'] = unlab(L)
    fol = noise(n, 51, 1.1, 10, 700, .25, 1.4)  # chlorite foliation with mica sheen
    tint(o, '#848a7e', smooth(1.0, 2.4, fol) * .5); shade(o, smooth(.8, 2.2, -fol), .75)
    o['arm'][..., 1] = np.clip(o['arm'][..., 1] - .14 * smooth(.3, 1.8, fol), .28, 1)
    tint(o, '#6b5a45', smooth(1.1, 2.4, noise(n, 52, 2.6, 1, 12)) * .45)
    return o

@recipe(2048, 9.0)
def gneiss_cliff(n, tile):
    o, h = scan('marble_cliff_05', n, '#827c74', 1.15, .7, .35, .16, (.95, .02), 1.25)
    L = oklab(o['col']); det = blur(noise(n, 61, 1.2, 3, 160, .35, 1.8), .7)  # felsic and mafic bands following the scan's steep foliation
    band = det + (h - .5) * 1.5
    tint(o, '#5b5a5c', smooth(.5, 1.8, band) * .5); tint(o, '#a59f95', smooth(.6, 1.9, -band) * .35); tint(o, '#8a6a4c', smooth(1.2, 2.5, noise(n, 62, 2.2, 2, 40, .5, 1.4)) * .45)
    return o

@recipe(2048, 2.2)
def rock_scree(n, tile):
    o, h = scan('rocks_ground_01', n, '#7e776d', 1.05, .7, .35, .15, (.95, .0)); return o

# ================================================================= ground
@recipe(2048, 2.4)
def dust_ground(n, tile):
    o, h = scan('dirt_floor', n, '#a58b6b', 1.15, .58, .5, .12, (1., .02), 1.2)
    f = noise(n, 71, 1.3, 30, 500) * .00035 + noise(n, 72, 2, 4, 40) * .0012; o['nrm'] = nadd(o['nrm'], f, tile)
    d, i, _ = worley(n, 90, 73); pick = rand_per(i[..., 0], 74); r = .12 + .22 * rand_per(i[..., 0], 75); st = smooth(1, .75, d[..., 0] / r) * (pick > .93)  # grit
    dome = np.sqrt(np.maximum(0, 1 - (d[..., 0] / r) ** 2)) * (pick > .93); o['nrm'] = nadd(o['nrm'], dome * r * tile / 90 * .8, tile)
    tint(o, '#8f7f6c', st * .8); o['arm'][..., 0] *= 1 - .45 * smooth(1.7, 1, d[..., 0] / r) * (pick > .93) * (1 - st); return o

@recipe(4096, 2.6)
def cracked_mud(n, tile):
    o, h = scan('mud_cracked_dry_03', n, '#a48e72', 1.1, .6, .45, .1, (1., .0), 1.05)
    crack = smooth(.35, .08, norm01(h - blur(h, n * .02), 1)); shade(o, crack, .5)
    tint(o, '#b9ab97', smooth(.6, 2, noise(n, 81, 2.4, 2, 20)) * .45); return o  # salt bloom

@recipe(2048, 2.2)
def river_pebbles(n, tile):
    o, h = scan('ganges_river_pebbles', n, '#7f756b', 1.0, .85, .35, .15, (.85, .0)); return shade(o, smooth(.3, .05, h), .6)

@recipe(2048, 2.0)
def dry_grass_ground(n, tile):
    o, h = scan('withered_grass', n, '#a08a5f', 1.15, 1.0, .55, .1, (1., .0), 1.2)
    a = strokes(n, 5200, 91, (.012, .04), (1, 2), (0, 2 * np.pi), .7, (.35, 1)); o['nrm'] = nadd(o['nrm'], blur(a, .7) * .0016, tile)
    tint(o, '#c2a870', a * .75); return shade(o, sat01(np.roll(a, (3, 3), (0, 1)) - a), .55)

@recipe(2048, 1.6)
def moss_ground(n, tile):
    o, h = scan('Ground037', n, '#525736', 1.15, .8, .4, .12, (.95, .0), 1.1)
    L = oklab(o['col']); g = smooth(-.01, .035, -(L[..., 1] - L[..., 1].mean()) + .012); v = noise(n, 102, 2.4, 1, 14); L[..., 1] -= (.014 + .010 * smooth(-1, 1, v)) * g; L[..., 2] += .010 * smooth(1, -1.2, v) * g; L[..., 0] -= .02 * smooth(-.5, 1.5, v) * g; o['col'] = unlab(L)
    b = noise(n, 101, .6, 120, 700); o['nrm'] = nadd(o['nrm'], b * .0004 * g, tile); shade(o, smooth(.4, 2, -b) * g, .6); tint(o, '#8a9448', smooth(1.1, 2.4, b) * g * .45); return o

@recipe(2048, 1.8)
def mud_wet(n, tile):
    o, h = scan('brown_mud_03', n, '#4b3e31', 1.0, .9, .4, .14, (.62, .0), 1.)
    lo = norm01(blur(h, 10) - blur(h, 220) * .6, 1); p = smooth(.42, .30, lo)  # water standing in the hollows
    a, b = to_slopes(o['nrm']); o['nrm'] = from_slopes(a * (1 - .96 * p), b * (1 - .96 * p)); o['arm'][..., 1] = mix(np.clip(o['arm'][..., 1], .28, 1), .05, p); o['arm'][..., 0] = mix(o['arm'][..., 0], 1, p * .7)
    return shade(o, p, .55)

@recipe(1024, 2.5)
def snow(n, tile):
    o, h = scan('Snow006', n, '#dfe4ea', .8, .5, .8, .1, (.6, .3), 1.)
    g = noise(n, 111, .4, 60, 500); o['nrm'] = nadd(o['nrm'], g * .0004 + noise(n, 112, 2.2, 3, 60, .7, 1.3) * .004, tile); o['arm'][..., 1] = np.clip(.72 - .22 * smooth(1.4, 2.6, g), .3, 1); return o

# ================================================================= organic
@recipe(2048, .9)
def wood_old(n, tile):
    o, h = scan('rough_wood', n, '#6b5642', 1.1, 1.1, .35, .15, (1., .24)); return o

@recipe(2048, 1.6)
def bark_banyan(n, tile):
    o, h = scan('bark_platanus', n, '#7a6d61', .82, .65, .3, .14, (.95, .02), 1.0)
    f = noise(n, 121, 2.2, 1, 9, .3, 1.3); o['nrm'] = nadd(o['nrm'], f * .005 + noise(n, 128, 2.6, 2, 24, .3, 1.5) * .0011, tile)  # vertical fluting
    d, i, _ = worley(n, 26, 122, cy=34, warp=(noise(n, 123, 2.2, 8, 200) * .008, noise(n, 124, 2.2, 8, 200) * .008)); r = .15 + .3 * rand_per(i[..., 0], 125)
    li = smooth(1, .8, d[..., 0] / r) * (rand_per(i[..., 0], 126) > .7) * smooth(-.6, .5, noise(n, 127, 3, 1, 5)); tint(o, '#a9a695', li * .75)  # crustose lichen
    shade(o, smooth(.6, 2, f), .8); o['arm'][..., 1] = sat01(o['arm'][..., 1] + .06 * li); return o

@recipe(2048, 1.1)
def thatch(n, tile):
    o, h = scan('thatch_roof_angled', n, '#8b7650', 1.25, .9, .4, .12, (1., .0), 1.1)
    st = noise(n, 131, .8, 10, 400, .1, 1.6); tint(o, '#c2a263', smooth(.8, 2.2, st) * .6); return shade(o, smooth(.6, 2.2, -st), .6)

@recipe(2048, .30)
def bone(n, tile):
    fib = noise(n, 141, .8, 14, 460, .05, 1.5); wav = noise(n, 142, 2.6, 1, 12, .5, 1)
    por, pi, _ = worley(n, 170, 143, cy=56, warp=(wav * .002, wav * .002)); sel = rand_per(pi[..., 0], 144); pr = .07 + .16 * rand_per(pi[..., 0], 145) ** 2
    dens = smooth(-.4, 1.8, noise(n, 146, 2.4, 1, 8, .5, 1)); pore = smooth(1.1, .3, por[..., 0] / pr) * (sel > 1 - .5 * dens)  # Haversian pores, thickest near the joints
    cr, ci, _ = worley(n, 11, 147, k=2, cy=1, warp=(noise(n, 148, 3.4, 2, 200, 1, 1) * .007 + fib * .0002, noise(n, 149, 3, 2, 60) * .02))  # drying cracks run along the shaft
    keep = smooth(-.5, 1.6, noise(n, 150, 2.6, 1, 9, .5, 1.4) + fib * .15); crack = smooth(.026 * keep + .0015, .0, cr[..., 1] - cr[..., 0]) * keep ** .7
    h = wav * .00022 + fib * .000010 - pore * .00009 - blur(crack, 1.) * .00032 + noise(n, 151, 1.6, 20, 400) * .000008
    st = norm01(noise(n, 152, 2.6, 1, 26, .4, 1.1) + fib * .18 + noise(n, 153, 1.4, 20, 300) * .12); seep = blur(crack, 9, 26) * 2.2  # soil and smoke stain creeping out of the cracks
    cav = sat01(crack * .8 + pore * .75 + smooth(1.4, 3., -fib) * .22)
    L = mix(hexc('#d9c8a5'), hexc('#bfa67b'), smooth(.4, .95, st)); L = mix(L, hexc('#e8dec7'), smooth(.4, .1, st) * .6); L = mix(L, hexc('#92704a'), sat01(seep) * .6); L = mix(L, hexc('#4d3320'), cav * .85); L = L * (1 + fib * .014)[..., None]
    return dict(col=sat01(L), nrm=normal(h, tile), arm=arm(ao(h, tile, .006, 1.6), np.clip(.43 + .14 * (st - .5) + .16 * sat01(seep) + .3 * cav + fib * .02, .2, 1), 0))

def _scales(n, nx, ny, seed, lift=1.5):
    """Imbricate scales: staggered lattice, free edge pointing down the image. Returns height, edge distance, id, local coords."""
    u, v = grid(n); r = np.random.default_rng(seed); ids = np.arange(nx * ny).reshape(ny, nx); jx = r.normal(0, .045, (ny, nx)); jy = r.normal(0, .05, (ny, nx)); js = 1 + r.normal(0, .05, (ny, nx)); jl = r.normal(0, .12, (ny, nx)); jr = r.normal(0, .05, (ny, nx))
    X, Y = u * nx, v * ny; best = np.full((n, n), -9., F); E = np.zeros((n, n), F); ID = np.zeros((n, n), np.int32); LX = np.zeros((n, n), F); LY = np.zeros((n, n), F)
    for dy in (-2, -1, 0, 1):
        ry = np.floor(Y).astype(int) + dy; row = ry % ny; off = (ry % 2) * .5
        for dx in (-1, 0, 1):
            rx = np.floor(X - off).astype(int) + dx; col = rx % nx
            x = X - (rx + .5 + off + jx[row, col]); y = Y - (ry + .5 + jy[row, col]); a = jr[row, col]; x, y = x + a * y * .5, y - a * x * .5
            s = js[row, col]; x = x / (.60 * s); y = y / (1.18 * s)  # half extents in cells: wide enough to overlap its neighbours
            t = np.where(y > 0, y / 1., -y / 1.); wid = np.where(y > 0, np.maximum(0, 1 - np.abs(t) ** 1.75) ** .72, np.sqrt(np.maximum(0, 1 - np.abs(t) ** 3)))  # lanceolate, blunt at the tip
            e = np.minimum(wid - np.abs(x), 1 - np.abs(y)); inside = e > 0
            hh = lift * (.5 + .5 * y) + jl[row, col] + .30 * (1 - x * x) * (1 - .4 * y) - .35 * np.exp(-e * 14)  # rises towards the free tip, domed, rolled edge
            hh = np.where(inside, hh, -9); m = hh > best; best[m] = hh[m]; E[m] = e[m]; ID[m] = ids[row, col][m]; LX[m] = x[m]; LY[m] = y[m]
    return best, E, ID, LX, LY

@recipe(2048, 2.0)
def serpent_scales(n, tile):
    H, e, i, x, y = _scales(n, 8, 12, 161); cell = tile / 12
    keel = np.exp(-(x / .09) ** 2) * smooth(-.9, .1, y) * smooth(1.0, .5, y)
    ring = np.sin(e * 40 + noise(n, 162, 2.4, 3, 60) * .8) * smooth(.0, .10, e) * smooth(.5, .15, e)  # growth rings near the rim
    rad = noise(n, 163, 1.1, 14, 420, .2, 1.8); pit = noise(n, 164, 1.3, 30, 700); lump = noise(n, 1641, 2.4, 6, 80)
    cd, ci, _ = worley(n, 30, 165, warp=(noise(n, 166, 3.6, 5, 200) * .012, noise(n, 167, 3.6, 5, 200) * .012)); dry = rand_per(i, 168)  # drought cracks, on some scales
    kp = smooth(.62, .85, dry + noise(n, 169, 2.4, 2, 14) * .12); crack = smooth(.055 * kp + .002, .0, cd[..., 1] - cd[..., 0]) * kp
    chip = smooth(.09, .03, e + noise(n, 170, 2.0, 10, 200) * .03) * (rand_per(i, 171) > .3)
    h = (H * .15 + keel * .05 + ring * .008 + rad * .0035 + pit * .0022 + lump * .010 - crack * .05 - chip * .035) * cell
    a = ao(h, tile, .10, 1.9, 8, 7); cav = sat01(1.35 - a * 1.5)
    dust = sat01(smooth(.45, .8, norm01(-y + noise(n, 172, 2, 2, 60) * .35)) * .55 + cav * .25 + smooth(.3, 1.8, noise(n, 173, 2.0, 1, 60) + pit * .25) * .45)
    tone = rand_per(i, 174, 3)
    c = mix(hexc('#474845'), hexc('#6a6456'), tone[..., :1]); c = mix(c, hexc('#4c4b36'), tone[..., 1:2] * .5); c = c * (1 + .07 * rad + .04 * pit + .05 * ring + .05 * lump)[..., None]
    c = mix(c, hexc('#9a907b'), smooth(.13, .02, e + pit * .006) * .55 + keel * .35); c = mix(c, hexc('#a08c6e'), dust * .7); c = mix(c, hexc('#1f1a15'), sat01(crack + smooth(.6, 1., cav)) * .8)
    r = np.clip(.50 + .32 * dust + .12 * cav - .12 * keel + .03 * pit + .15 * crack, .3, .98)
    return dict(col=sat01(c), nrm=normal(blur(h, .6), tile), arm=arm(a, r, 0))

@recipe(2048, .8)
def skin_ash_crack(n, tile):
    wx, wy = noise(n, 181, 3.8, 4, 300) * .013, noise(n, 182, 3.8, 4, 300) * .013
    d, i, _ = worley(n, 13, 183, k=3, warp=(wx, wy)); g = d[..., 1] - d[..., 0]
    d2, i2, _ = worley(n, 44, 184, warp=(wx * 1.1, wy * 1.1)); g2 = d2[..., 1] - d2[..., 0]
    d3, i3, _ = worley(n, 130, 1841, warp=(wx, wy)); g3 = d3[..., 1] - d3[..., 0]
    ragged = noise(n, 1851, 1.8, 40, 500) * .006; wide = .035 + .06 * smooth(-1, 1.6, noise(n, 185, 2.4, 1, 10)); c1 = smooth(wide, wide * .3, g + ragged)
    k2 = smooth(-.1, 1., noise(n, 186, 2.4, 2, 14) + (rand_per(i[..., 0], 187) - .5) * 1.4); c2 = smooth(.085 * k2 + .002, .0, g2 + ragged) * k2; c3 = smooth(.09, .0, g3) * smooth(.4, 1.6, noise(n, 1871, 2.2, 2, 24)) * .6
    t = rand_per(i[..., 0], 188, 3) - .5; t2 = rand_per(i2[..., 0], 1881) - .5; curl = smooth(.5, .08, g); u, v = grid(n)  # plates lift at the rim as clay does
    fl = smooth(.62, .80, rand_per(i2[..., 0], 190) * .7 + smooth(.5, .0, g) * .32 + noise(n, 189, 2., 10, 160) * .05)  # flakes lost along the cracks
    fine = noise(n, 191, 1.2, 50, 800); lump = noise(n, 192, 2.4, 3, 40)
    h = (t[..., 0] * .6 + curl * .7 * (1 - c1) + t2 * .10 * k2 + lump * .25 + fine * .018 - fl * .26 - c2 * .42 - c3 * .14 - c1 * 2.4) * .0021
    a = ao(h, tile, .02, 1.5); cav = sat01(1.4 - 1.6 * a)
    ash = sat01(.5 + .22 * noise(n, 193, 2.2, 1, 40) + .35 * curl * (1 - c1) - .6 * fl + .05 * fine)
    c = mix(hexc('#75665a'), hexc('#aba295'), ash); c = mix(c, hexc('#8f7258'), smooth(.1, .5, t[..., 1]) * .4); c = c * (1 + fine * .03 + lump * .04)[..., None]
    c = mix(c, hexc('#5a4838'), fl * .5); c = mix(c, hexc('#241a13'), sat01(c1 * 1.1 + c2 * .75 + c3 * .5 + cav * .2))
    return dict(col=sat01(c), nrm=normal(blur(h, .8), tile), arm=arm(a, np.clip(.86 + .03 * fine - .08 * fl + .1 * c1, .6, 1), 0))

# ================================================================= made
@recipe(2048, 1.6)
def plaster_lime(n, tile):
    o, h = scan('white_plaster_02', n, '#bfb298', 1.0, .75, .45, .13, (1., .0), .55)
    w = noise(n, 201, 2.4, 2, 26); o['nrm'] = nadd(o['nrm'], w * .0016, tile)  # hand trowelling
    cd, _, _ = worley(n, 7, 202, warp=(noise(n, 203, 2.9, 3, 200) * .022, noise(n, 204, 2.9, 3, 200) * .022)); cr = smooth(.014, .0, cd[..., 1] - cd[..., 0]) * smooth(.3, 1.3, noise(n, 205, 2, 1, 8)); o['nrm'] = nadd(o['nrm'], -blur(cr, 1) * .0012, tile); shade(o, cr, .45)
    tint(o, '#9c8059', smooth(.6, 3., noise(n, 206, 2.0, 1, 200, .6, 1.3)) * .6); tint(o, '#d8cfbb', smooth(.5, 2, -w) * .5); return o

@recipe(1024, .6)
def terracotta(n, tile):
    u, v = grid(n); wob = noise(n, 211, 2.6, 1, 6) * .006
    wheel = np.sin(2 * np.pi * (v + wob) * 34 + noise(n, 212, 2.2, 1, 14)) * (.6 + .4 * noise(n, 213, 2, 1, 8)) ; fine = noise(n, 214, 1.0, 20, 500, 1.4, .08)
    d, i, _ = worley(n, 90, 215); pr = .08 + .16 * rand_per(i[..., 0], 216); sel = rand_per(i[..., 0], 217); pit = smooth(1, .5, d[..., 0] / pr) * (sel > .85); grit = smooth(1, .6, d[..., 0] / pr) * (sel < .16)
    scr = strokes(n, 70, 218, (.03, .2), (1, 2), (-.2, .2), .5)
    h = wheel * .00022 + fine * .00005 + noise(n, 219, 1.4, 20, 400) * .00006 + noise(n, 220, 2.4, 1, 8) * .0008 - pit * .0007 + grit * .0002 - scr * .00025
    a = ao(h, tile, .012, 1.4); fire = norm01(noise(n, 221, 2.6, 1, 14)); salt = smooth(.8, 3.4, noise(n, 222, 1.5, 4, 300) + noise(n, 223, 3, 1, 4) * .8)
    c = mix(hexc('#8f5539'), hexc('#a87352'), fire[..., None]); c = mix(c, hexc('#5c3a2a'), (smooth(.3, 1.3, 1 - fire + fine * .02) * .45)[..., None]); c = c * (1 + wheel * .03 + fine * .035)[..., None]
    c = mix(c, hexc('#c4ab93'), (salt * .42 + grit * .5)[..., None]); c = mix(c, hexc('#4a2718'), (pit * .8 + scr * .35)[..., None])
    return dict(col=sat01(c), nrm=normal(h, tile), arm=arm(a, np.clip(.78 + .05 * fine - .12 * smooth(.5, 1.6, wheel) * .5 + .1 * salt, .45, 1), 0))

@recipe(1024, .27)
def cloth_cotton(n, tile):
    o, h = scan('rough_linen', n, '#d6cdbd', 1.35, .18, .6, .1, (1., .02), 1.35)
    s = noise(n, 231, .8, 8, 300, .06, 1.6) + noise(n, 232, .8, 8, 300, 1.6, .06); tint(o, '#b9ab93', smooth(1.4, 3.2, s) * .35); return o  # khadi slubs, tint-neutral

@recipe(1024, .24)
def cloth_silk(n, tile):
    u, v = grid(n); N = 128  # satin-faced silk with a self-coloured buti woven in: tint-neutral, the motif lives in sheen and relief
    ph = np.floor(v * N * 2); wv = (np.abs(np.sin(np.pi * (u * N + ph * .4))) ** .6); weft = np.abs(np.sin(np.pi * v * N * 2)) ** .5
    g = 6; X, Y = u * g, v * g; row = np.floor(Y); x = (X + .5 * (row % 2)) % 1 - .5; y = Y % 1 - .5; y = -y
    r = np.hypot(x * 1.15, y - .02); th = np.arctan2(x * 1.15, y - .02); pet = .20 * (.62 + .38 * np.abs(np.cos(th * 2.5)) ** .7); lotus = smooth(.012, -.012, r - pet) * (1 - smooth(.012, -.012, np.abs(r - .085) - .008)); stem = smooth(.012, -.004, np.abs(x + .02 * np.sin(y * 20)) - .010) * (y < -.12) * (y > -.36); leaf = smooth(.015, -.01, np.hypot((np.abs(x) - .07) * 1.0, (y + .24) + (np.abs(x) - .07) * -.8) / 1 - .045)
    m = sat01(lotus + stem + leaf); tw = np.abs(np.sin(np.pi * (u * N * 1.0 + v * N * 1.0))) ** .7
    slub = noise(n, 241, .9, 6, 300, 1.5, .05); h = mix(wv * .35 + weft * .65, tw * 1.2 + .5, m) * .00006 + blur(m, 1.2) * .00012 + slub * .00001 + noise(n, 242, 2.4, 1, 10) * .0004
    lum = 1 + slub * .02 - (1 - weft) * .10 * (1 - m) + .06 * m - .08 * (1 - tw) * m
    c = hexc('#d2cabb') * lum[..., None]
    return dict(col=sat01(c), nrm=normal(h, tile), arm=arm(np.clip(.9 + .1 * weft, 0, 1), np.clip(mix(.40, .27, m) + slub * .02, .15, 1), 0))

@recipe(1024, .5)
def leather(n, tile):
    o, h = scan('brown_leather', n, '#5e3d27', 1.1, .85, .5, .12, (.85, .02), 1.25)
    s = strokes(n, 160, 251, (.02, .16), (1, 2), (0, np.pi), .6); wear = smooth(-.2, 2.8, noise(n, 252, 1.8, 1, 200)); tint(o, '#8a6240', s * .5 + wear * .4); o['arm'][..., 1] = np.clip(o['arm'][..., 1] + .12 * wear - .05, .3, 1); o['nrm'] = nadd(o['nrm'], -s * .00012, tile); return o

# ================================================================= metal
def _dents(n, cells, seed, depth, tile, soft=5.):
    """Planishing marks: overlapping shallow spherical facets, creases between them softened."""
    d, i, _ = worley(n, cells, seed, .85, 4, warp=(noise(n, seed + 1, 2.4, 2, 20) * .004, noise(n, seed + 2, 2.4, 2, 20) * .004)); off = rand_per(i, seed + 3, 1) if False else np.stack([rand_per(i[..., k], seed + 3) for k in range(4)], -1)
    q = d ** 2 + off * .25; w = np.exp(-soft * (q - q.min(-1, keepdims=True)) * 4); s = -np.log(w.sum(-1)) / (soft * 4) + q.min(-1); return norm01(s, .05), i[..., 0]
def _metal(base, dark, grime_col, h, tile, grime, tone, rough, metal, a=None, ar=.01, ak=1.3):
    a = ao(h, tile, ar, ak) if a is None else a
    c = mix(hexc(base), hexc(dark), tone[..., None]); c = mix(c, hexc(grime_col), grime[..., None])
    return dict(col=sat01(c), nrm=normal(h, tile), arm=arm(a, np.clip(rough, .08, 1), sat01(metal)))

@recipe(1024, .25)
def gold(n, tile):
    s, i = _dents(n, 16, 261, 0, tile); scr = strokes(n, 420, 265, (.02, .22), (1, 1), (0, np.pi), .3, (.1, .7)); f = noise(n, 266, 1.2, 40, 500); lo = noise(n, 267, 2.4, 1, 16)
    h = s * .00050 - scr * .000006 + f * .0000016 + lo * .00016; cav = smooth(.72, 1.0, s) * smooth(-.6, 1.2, lo + f * .2); g = cav * .34
    return _metal('#ffdc93', '#e9b867', '#5a3416', h, tile, g, norm01(lo + f * .25) * .55, .20 + .09 * norm01(lo) + .22 * g + scr * .10 + f * .010, 1 - g * .75)

@recipe(1024, .30)
def brass(n, tile):
    u, v = grid(n); lathe = noise(n, 271, .5, 20, 512, 1, .01); scr = strokes(n, 600, 272, (.02, .3), (1, 1), (-.5, .5), .4, (.1, .8)); lo = noise(n, 273, 2.3, 1, 18); sp = noise(n, 274, 1.5, 12, 220)
    tar = smooth(-.6, 2.3, lo + sp * .35); spot = smooth(1.7, 2.6, sp + lo * .3); h = lathe * .0000022 - scr * .000008 + noise(n, 275, 2.6, 1, 10) * .00025 - spot * .00001
    return _metal('#ecd28a', '#a07b3a', '#3d2a16', h, tile, sat01(tar * .30 + spot * .55), tar * .75, .23 + .24 * tar + .2 * spot + scr * .08 + lathe * .008, 1 - .5 * spot - .15 * tar)

@recipe(1024, .30)
def copper(n, tile):
    s, i = _dents(n, 26, 281, 0, tile); lo = noise(n, 285, 2.3, 1, 20); sp = noise(n, 286, 1.6, 10, 200); scr = strokes(n, 300, 287, (.02, .2), (1, 1), (0, np.pi), .3, (.1, .6))
    ox = smooth(-.8, 2.1, lo + sp * .4); cr = smooth(.7, 1., s) * smooth(-.2, 1.3, sp + lo * .4); h = s * .00022 - scr * .000006 + noise(n, 288, 1.4, 30, 400) * .0000025
    o = _metal('#eca986', '#93573c', '#35200f', h, tile, sat01(ox * .35), ox * .7, .27 + .22 * ox + .2 * cr + scr * .08, 1 - .3 * ox)
    ver = cr * .55; o['col'] = mix(o['col'], hexc('#5f9181'), ver[..., None]); o['arm'][..., 2] *= 1 - ver; return o

@recipe(1024, .45)
def iron(n, tile):
    s, i = _dents(n, 14, 291, 0, tile, 3.); lo = noise(n, 295, 2.2, 1, 24); sp = noise(n, 296, 1.5, 10, 260); f = noise(n, 297, 1., 40, 500)
    d, k, _ = worley(n, 44, 298, warp=(noise(n, 299, 1.6, 6, 160) * .008,) * 2); flake = smooth(.35, .75, rand_per(k[..., 0], 300) + lo * .18) * smooth(.02, .10, d[..., 1] - d[..., 0])  # forge scale
    rust = smooth(.7, 2.2, lo * .8 + sp * .7); pit = smooth(1.6, 2.6, sp); h = s * .00050 + flake * .000055 + sp * .000014 + f * .000005 - pit * .00012 + rust * f * .00003
    c = mix(hexc('#77767a'), hexc('#4d4b4e'), norm01(lo + sp * .3)[..., None]); c = mix(c, hexc('#36353a'), (flake * .55)[..., None]); c = c * (1 + f * .03)[..., None]; c = mix(c, hexc('#6e3f26'), (rust * .85)[..., None]); c = mix(c, hexc('#2a1a12'), (pit * .7)[..., None])
    return dict(col=sat01(c), nrm=normal(h, tile), arm=arm(ao(h, tile, .015, 1.4), np.clip(.44 + .10 * flake + .38 * rust + .05 * sp + .02 * f, .2, 1), sat01(1 - .92 * rust - .5 * pit - .12 * flake)))

@recipe(2048, .9)
def bronze_aged(n, tile):
    lo = noise(n, 301, 2.6, 1, 10); mid = noise(n, 302, 2.2, 5, 120); f = noise(n, 303, 1.2, 60, 900); gr = noise(n, 3031, 1.0, 90, 600)
    d, i, _ = worley(n, 120, 304); pr = .06 + .22 * rand_per(i[..., 0], 305) ** 2; pit = smooth(1, .3, d[..., 0] / pr) * (rand_per(i[..., 0], 306) > .85)  # casting pits
    s, _ = _dents(n, 12, 307, 0, tile, 3.); scr = strokes(n, 260, 311, (.01, .14), (1, 2), (0, np.pi), .4, (.2, .9)); streak = noise(n, 312, 1.4, 6, 260, .06, 1.3)
    h = lo * .0016 + s * .0010 + mid * .00030 + f * .000016 - pit * .0010 - scr * .00005
    cav = blur(h, 60) - h; cav = cav / cav.std(); a = ao(h, tile, .03, 1.7)
    fz = noise(n, 317, 1.7, 12, 500); ver = sat01(smooth(1.05, 1.75, cav * .75 + streak * .30 + lo * .30 + fz * .65) + pit * .9); rub = smooth(-.2, 2.2, -cav * .8 - lo * .3 + fz * .35)
    pat = norm01(mid * .5 + lo * .4 + fz * .5 + gr * .1)
    c = mix(hexc('#83613a'), hexc('#5b4129'), pat); c = mix(c, hexc('#6e3d28'), smooth(.8, 2.4, noise(n, 316, 2, 3, 80)) * .4); c = mix(c, hexc('#b58d55'), rub * .6); c = c * (1 + f * .025)[..., None]
    vc = mix(hexc('#6d8a78'), hexc('#4d6a5c'), norm01(noise(n, 313, 1.6, 8, 200))); vc = mix(vc, hexc('#9aac98'), smooth(1, 2.4, noise(n, 314, 1.4, 20, 400)) * .6)
    c = mix(c, vc, ver * .8); c = mix(c, hexc('#2b2018'), scr * .25 + pit * .3)
    h = h + ver * (noise(n, 315, 1.2, 40, 600) * .00004 + .00005)  # crust
    r = mix(.47 + .12 * (pat - .5), .31, rub) + f * .012 + scr * .06; r = mix(r, .88, ver)
    return dict(col=sat01(c), nrm=normal(h, tile), arm=arm(a, np.clip(r, .2, 1), sat01(1 - ver * .9 - .10 * pat * (1 - rub))))
