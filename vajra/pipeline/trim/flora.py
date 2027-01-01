"""Shared carved vocabulary: ribbons and plumes, lobed leaves, blossoms, buds, feathers, small birds."""
from carve import *

def frame(P):
    d = np.gradient(P[:, :2], axis=0); d /= np.maximum(np.linalg.norm(d, axis=1), 1e-9)[:, None]; return np.stack([-d[:, 1], d[:, 0]], 1)
def ribbon(pt, path, width, z, prof=None, nu=None, lift=None, ridges=3, dome=.55, depth=.18, rim=.0, over=0., wob=0., n=None):
    """Strip along a 2D/3D spline. width: half widths along it, z: base heights along it. Cross-section is a dome cut by `ridges` flutes."""
    P = spline(path, n or 160); L_ = np.linalg.norm(np.diff(P[:, :2], axis=0), axis=1).sum(); n = n or int(np.clip(L_ * pt.ppc * .8, 40, 900)); P = spline(path, n); N = frame(P); t = np.linspace(0, 1, n)
    W = lerp_r(width, n); k = np.hanning(max(5, n // 16)); W = np.convolve(np.pad(W, len(k) // 2, 'edge'), k / k.sum(), 'valid')[:n]; Z0 = lerp_r(z, n) + (P[:, 2] if P.shape[1] > 2 else 0); nu = nu or int(np.clip(W.max() * 2.2 * pt.ppc, 14, 240)); u = np.linspace(-1, 1, nu)[None, :]; W_ = W[:, None]
    if wob: W_ = W_ * (1 + wob * np.sin(t * 40)[:, None])
    d = np.sqrt(np.clip(1 - u * u, 0, 1)); Z = Z0[:, None] + W_ * dome * d
    if ridges: Z = Z - np.minimum(depth, W_ * .5) * (1 - np.abs(np.sin(np.pi * (u + 1) * .5 * ridges))) ** 2.2 * (np.abs(u) < .97) * smooth(0, .06, t)[:, None]
    if rim: Z = Z + rim * smooth(.72, .84, np.abs(u)) * (1 - smooth(.95, 1, np.abs(u)))
    XY = P[:, None, :2] + N[:, None, :] * (u * W_)[..., None]
    pt.grid(np.concatenate([XY, Z[..., None]], -1)); return P
def curl(c, r0, a0, turns, sgn=1, r1=.12, n=40, lead=None):
    """Spiral path of points ending at centre c. a0: starting angle (deg), r0 start radius."""
    t = np.linspace(0, 1, n); a = np.radians(a0) + sgn * t * turns * 2 * np.pi; r = r0 * (1 - t) ** .85 + r1 * r0 * t; P = np.stack([c[0] + r * np.cos(a), c[1] + r * np.sin(a)], 1); return P if lead is None else np.vstack([lead, P])
def lobe(pt, x, y, ang, L_, w, z0, z1, hook=60, ridges=3, tip=True, dome=.6):
    """A single foliate lobe that leaves its stem at ang degrees and hooks over by `hook` degrees, ending in a ball curl."""
    t = np.linspace(0, 1, 14); a = np.radians(ang + hook * t ** 1.5); d = L_ / 13; P = np.vstack([[x, y], np.array([x, y]) + np.cumsum(np.stack([np.cos(a), np.sin(a)], 1) * d, 0)[:-1]])
    ribbon(pt, P, [w * .22, w * .74, w * 1.04, w * 1.06, w * .88, w * .60, w * .34, w * .2], [z0 - .5, z0 + (z1 - z0) * .25, z0 + (z1 - z0) * .6, z1 - .1, z1 + .1, z1 + .25, z1 + .3, z1 + .1], ridges=ridges, dome=dome * .8, depth=.17)
    if tip: pt.balls([P[-1]], w * .40, z=[z1 + .1])
    return P
def acanthus(pt, path, w, z0, z1, n=5, sides=(1, -1), sweep=.85, cup=.5, env=None, rib=True, tip=True, drill=True, skew=.8, lobez=.30):
    """Lobed foliage grown along a midrib: fluted lobes lean towards the tip, eyelets drilled where they part, tips rolled out of the wall."""
    P0 = spline(path, 200); L_ = np.linalg.norm(np.diff(P0, axis=0), axis=1).sum(); nv = int(np.clip(L_ * pt.ppc * 1.7, 90, 1500)); P = spline(path, nv); N = frame(P); T = np.stack([N[:, 1], -N[:, 0]], 1); v = np.linspace(0, 1, nv); nu = int(max(24, w * 1.25 * pt.ppc)); u = np.linspace(0, 1, nu)[None, :]
    E = np.interp(v, *spline(env or [(0, .42), (.16, .80), (.36, 1.0), (.60, .86), (.82, .56), (1, .20)], 100).T)[:, None]; ph = n * v; f = (ph - np.floor(ph)); f[-1] = 1; g = (f ** skew)[:, None]; ar = np.sqrt(np.clip(1 - np.abs(2 * g - 1) ** 2.3, 0, 1)); R = .40 + .60 * ar; W = w * E * R
    Z = (z0 + (z1 - z0) * v)[:, None] + cup * np.sin(np.pi * .62 * u) + lobez * (w * E) ** .75 * ar * smooth(.08, .75, u) - .13 * np.exp(-((g - .5) / .055) ** 2) * smooth(.12, .3, u) * smooth(1, .85, u) + .42 * smooth(.62, .95, u) * ar - .5 * smooth(.94, 1, u) - .10 * (1 - np.abs(np.sin(np.pi * g * 3))) ** 3 * smooth(.2, .5, u) * smooth(1, .85, u)
    dT = np.gradient(T, axis=0) / np.maximum(np.linalg.norm(np.gradient(P, axis=0), axis=1), 1e-6)[:, None]; kap = np.convolve(np.pad((dT * N).sum(1), 20, 'edge'), np.ones(41) / 41, 'valid')
    for sd in sides:
        lim = .8 / np.maximum(sd * kap, 1e-3); lim = np.convolve(np.pad(lim, 20, 'edge'), np.ones(41) / 41, 'valid')[:, None]; W1 = lim * np.tanh(w * E / lim) * R; W = W1
        d = W * u; h = sweep * (W / R) * (u * R) ** 1.8; XY = P[:, None, :2] + sd * N[:, None, :] * d[..., None] + T[:, None, :] * h[..., None]; pt.grid(np.concatenate([XY, np.broadcast_to(Z, d.shape)[..., None]], -1))
        if drill:
            for j in range(1, n): i = int(np.clip(j / n, 0, 1) * (nv - 1)); e = W[i, 0] / R[i, 0]; q = P[i] + sd * N[i] * e * .47 + T[i] * sweep * e * .16; pt.balls([q], min(.55, e * .11), sub=True, lift=.35)
    if rib: ribbon(pt, P[::max(1, nv // 60)], [w * .13, w * .15, w * .12, w * .07], [z0 + .35, z0 + .65, z1 + .55, z1 + .5], ridges=2, dome=1.0, depth=.12)
    if tip: q = np.degrees(np.arctan2(T[-1, 1], T[-1, 0])); lobe(pt, *P[int(nv * .93)], q, w * .55, w * .17, z1 + .2, z1 + .8, 50 * sides[0] if len(sides) == 1 else 35, 2)
    return P
def leaf(pt, path, w, z0, z1, n=5, spread=62, hook=38, tipcurl=True, len_=1.):
    """Hoysala foliage: a midrib with pairs of hooked lobes shrinking to a curled tip."""
    return acanthus(pt, path, w * .78 * len_, z0, z1, n)
def blossom(pt, x, y, r, z, n=8, rings=2, tilt=1., rot=0., seeds=True, rise=1.0):
    """Open lotus seen from the front: ranks of pointed petals round a seed pod."""
    from row0_lotus import petal
    for k in range(rings):
        rr = r * (1 - .27 * k); m = n
        for i in range(m): petal_rot(pt, x, y, rr, 2 * np.pi * rr / m * (.82 if k == 0 else .86), rot + (i + .5 * (k % 2)) * 360 / m, z + k * .55 * rise + (.0 if i % 2 else .12), rise, r0=r * .16)
    c = r * (.33 if rings > 1 else .3); zt = z + rings * .6 * rise; pt.balls([(x, y)], c, z=[zt - c * .55], squash=1.25)
    if seeds: pt.balls([(x + c * .56 * np.cos(a), y + c * .56 * np.sin(a)) for a in np.arange(6) * np.pi / 3], c * .19, .2); pt.balls([(x, y)], c * .2, .2); a = np.linspace(0, 2 * np.pi, 60); pt.tube([(x + c * .97 * np.cos(q), y + c * .97 * np.sin(q)) for q in a], c * .13, .1, spline_=False)
def petal_rot(pt, x, y, L_, w, ang, z0, rise, r0=0., curl_=.55, veins=3):
    nu, nv = int(max(16, w * pt.ppc * 1.0)), int(max(24, L_ * pt.ppc * 1.1)); u = np.linspace(-1, 1, nu)[None, :]; v = np.linspace(0, 1, nv)[:, None]
    pr = np.interp(v[:, 0], *spline([(0, .42), (.3, .84), (.52, 1), (.68, .84), (.82, .47), (.92, .18), (1, 0)], 120).T)[:, None]; m = pr * w * .5 * (1 - np.abs(u))
    z = z0 + rise * (.3 + .9 * v ** 1.4) + .16 * w * (1 - u * u) ** .5 * np.sin(np.pi * np.clip(v * .85 + .1, 0, 1)) + .10 * w * np.sin(np.pi * np.abs(u)) * np.sin(np.pi * v) - .16 * np.exp(-(u * pr * w * .5 / .16) ** 2) * smooth(.05, .3, v) * smooth(1, .7, v) + .10 * smooth(0, .12, m) * (1 - smooth(.3, .45, m)) + curl_ * smooth(.72, 1, v) ** 1.5 * rise - .05 * (1 - np.abs(np.sin(np.pi * np.abs(u) * veins))) ** 3 * np.sin(np.pi * v)
    t = np.radians(ang); s = r0 + (L_ - r0) * v; X_ = x + s * np.cos(t) - u * pr * w * .5 * np.sin(t); Y_ = y + s * np.sin(t) + u * pr * w * .5 * np.cos(t); pt.grid(np.stack(np.broadcast_arrays(X_, Y_, z), -1))
def bud(pt, x, y, ang, L_, z):
    """Half-open lotus bud in side view with sepals."""
    for a, k, zz in ((-34, .74, 0), (34, .74, 0), (-19, .92, .35), (19, .92, .35), (0, 1.0, .75)): petal_rot(pt, x, y, L_ * k, L_ * .46, ang + a, z + zz, .7, veins=2)
    for a in (-40, 0, 40): petal_rot(pt, x, y, L_ * .46, L_ * .30, ang + a, z + 1.2 - abs(a) * .008, .5, veins=1)
    pt.balls([(x, y)], L_ * .13, z=[z + 1.2])
def feather(pt, x, y, ang, L_, w, z0, z1, bend=0., barbs=1.0, tip=.75, shaft=.16, blunt=.35):
    t = np.linspace(0, 1, 16); a = np.radians(ang + bend * t); P = np.stack([x + np.r_[0, np.cumsum(np.cos(a[:-1]))] * L_ / 15, y + np.r_[0, np.cumsum(np.sin(a[:-1]))] * L_ / 15], 1); n = int(max(24, L_ * pt.ppc)); P = spline(P, n); N = frame(P); v = np.linspace(0, 1, n)[:, None]; nu = int(max(12, w * 2.2 * pt.ppc)); u = np.linspace(-1, 1, nu)[None, :]
    W = w * np.minimum(.62 + .38 * smooth(0, .5, v), np.sqrt(np.clip(1 - np.clip((v - (1 - blunt)) / blunt, 0, 1) ** 2, 0, 1)) + 1e-3); Z = z0 + (z1 - z0) * v + .30 * w * np.sqrt(np.clip(1 - u * u, 0, 1)) + shaft * np.exp(-(u * W / .14) ** 2) * (1 - .5 * v); Z -= barbs * .07 * (1 - np.abs(np.sin((v * L_ - np.abs(u) * W * .9) * 3.6))) ** 2
    pt.grid(np.concatenate([P[:, None, :] + N[:, None, :] * (u * W)[..., None], Z[..., None]], -1))
def scales(pt, mask, ang, s, depth=.2, o=(0, 0)):
    """Imbricated breast feathers cut into the surface under mask. They point along ang (deg)."""
    t = np.radians(ang); a = ((pt.X - o[0]) * np.cos(t) + (pt.Y - o[1]) * np.sin(t)) / s; b = (-(pt.X - o[0]) * np.sin(t) + (pt.Y - o[1]) * np.cos(t)) / s
    best = np.full(a.shape, -1., F)
    for k in range(3):  # overlapping rows: later rows lie under earlier ones
        row = np.floor(a) + 1 - k; off = (row % 2) * .5; fb = b - off - np.round(b - off); fa = a - row; r = np.hypot(np.clip(fa, 0, None), fb * 1.05); ins = (r < .62) & (fa > -1.); h = 1 - .55 * np.clip(fa + .9, 0, 2) * 0 + .5 * fa - .5 * (r / .62) ** 6 * .5 - .10 * np.exp(-(fb / .07) ** 2); best = np.where(ins & (best < h), h, best)
    pt.H += np.where(mask & (best > -1), depth * (best - .8), np.where(mask, -depth * 1.4, 0)).astype(F)
