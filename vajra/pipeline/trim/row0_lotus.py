"""Row 0: dvi-padma, the double lotus course. Broad petals hang below a beaded waist, smaller ones rise above it. 400 x 50 cm."""
from carve import *

def petal(pt, x, y, w, h, z0, rise, up=1, curl=2.2, tilt=0., seed=0, inner=True, nu=None, nv=None, bulge=2.0, vein=.16, ang=None):
    """One lotus petal rooted at (x,y), h cm long. Twin convex lobes, midrib, engraved veins, rolled lip, tip curling out of the wall."""
    r = np.random.default_rng(seed); nu = nu or int(w * pt.ppc * .9); nv = nv or int(h * pt.ppc * 1.1); u = np.linspace(-1, 1, nu)[None, :]; v = np.linspace(0, 1, nv)[:, None]
    a = r.uniform(-1, 1, 6); prof = np.interp(v[:, 0], *spline([(0, .58), (.14, .78), (.33, .97), (.46, 1.0), (.58, .94), (.69, .76), (.78, .51), (.85, .31), (.92, .165), (.97, .085), (1, .0)], 200).T)[:, None]
    e = 1 - np.abs(u)                                   # 0 at the margin
    lobe = np.sin(np.pi * np.clip(np.abs(u), 0, 1) ** .8) ** 1.1    # each half swells on its own
    z = z0 + rise * v ** 1.15 + bulge * (.5 * np.sqrt(np.clip(1 - u * u, 0, 1)) + .62 * lobe) * np.sin(np.pi * np.clip(v * .8 + .14, 0, 1)) ** .8
    env = smooth(.03, .16, v) * smooth(1., .82, v)
    z += .50 * np.exp(-(u * prof * w * .5 / .42) ** 2) * env - .34 * np.exp(-((np.abs(u) * prof * w * .5 - .85) / .26) ** 2) * env                    # midrib with flanking cuts
    nvn = max(4, int(w * .42)); q = np.abs(u) ** 1.1 + .035 * np.sin(v * 7 + a[0] * 3); veins = np.abs(np.sin(np.pi * (q * nvn + .10 * a[0]))); z -= vein * (1 - veins) ** 3.5 * env ** .5 * smooth(.10, .2, np.abs(u)) * smooth(.06, .2, e) * (.55 + .45 * np.sin(v * np.pi))   # veins run base to tip
    margin = prof * w * .5 * e; lip = smooth(0, .22, margin) * (1 - smooth(.75, 1.05, margin)); z += .34 * lip * env ** .3 - .30 * np.exp(-((margin - 1.25) / .24) ** 2) * env - .8 * (1 - smooth(0, .22, margin))
    c = smooth(.70, 1., v); z += curl * c ** 1.5 - curl * .35 * smooth(.95, 1, v)     # curled tip
    yl = h * (v - .10 * c ** 2 * curl / 2.2); xl = u * prof * w * .5 * (1 + .015 * a[1]) + .02 * w * a[2] * v ** 2; xl += .10 * np.sin(v * 17 + a[3] * 3 + np.sign(u)) * smooth(.8, 1., np.abs(u))
    if ang is not None: t = np.radians(ang); pt.grid(np.stack(np.broadcast_arrays(x + yl * np.cos(t) - xl * np.sin(t), y + yl * np.sin(t) + xl * np.cos(t), z), -1)); return pt
    t = np.radians(tilt + a[4] * .8); X_ = x + xl * np.cos(t) + yl * np.sin(t) * up * 1.; Y_ = y + up * (yl * np.cos(t)) - xl * np.sin(t) * up * 0
    pt.grid(np.stack(np.broadcast_arrays(X_, Y_, z), -1)); return pt

def build(ppc=10.24):
    H = np.zeros((int(50 * ppc), int(400 * ppc)), F); W = Patch(0, 0, 400, 50, ppc, 0.); n = 20; p = 400 / n; y = W.Y
    # architecture under the petals: a bell curve that swells to the lower edge, the waist astragal, the top fillet
    yy = y[:, 0]; base = np.interp(yy, [0, 1.6, 2.4, 12, 27, 30, 31, 36, 37, 48, 48.4, 50], [3.2, 3.2, 1.2, 1.0, .6, .5, .6, .6, .5, .4, 3.0, 3.0]); W.H[:] = base[:, None]
    rg = np.random.default_rng(5)
    for i in range(-1, n + 1):
        s = i % n; q = np.random.default_rng(100 + s).uniform(-1, 1, 8)
        petal(W, (i + .5) * p, 31.0, p * .95, 28.6, .8, 1.2, -1, 1.3, 0, 300 + s, bulge=1.1)         # tips of the hidden rank
    for i in range(-1, n + 1):
        s = i % n; q = np.random.default_rng(200 + s).uniform(-1, 1, 8)
        petal(W, i * p, 31.4, p * 1.07, 28.4 + .35 * q[0], 1.7, 2.2 + .25 * q[1], -1, 2.6 + .4 * q[2], 0, 700 + s, bulge=2.0)
    n2 = 28; p2 = 400 / n2
    for i in range(-1, n2 + 1): petal(W, (i + .5) * p2, 36.0, p2 * .92, 12.1, .8, .8, 1, 1.0, 0, 500 + i % n2, bulge=.8, vein=.12)
    for i in range(-1, n2 + 1): q = np.random.default_rng(900 + i % n2).uniform(-1, 1, 3); petal(W, i * p2, 35.6, p2 * 1.03, 12.3 + .3 * q[0], 1.5, 1.4, 1, 1.9 + .3 * q[1], 0, 900 + i % n2, bulge=1.3, vein=.12)
    # calyx tongues between the big petals, then the waist: two reeds and a pearl string
    for i in range(-1, n + 1): petal(W, (i + .5) * p, 31.2, 5.4, 9.2, 2.4, 1.0, -1, 1.2, 0, 1100 + i % n, bulge=.8)
    for yc, r, z in ((31.0, .75, 3.4), (36.1, .75, 3.0)): W.H = np.maximum(W.H, np.where(np.abs(y - yc) < r, z + np.sqrt(np.clip(r * r - (y - yc) ** 2, 0, None)), -9).astype(F))
    W.H = np.maximum(W.H, np.where(np.abs(y - 33.55) < 1.9, 2.2, -9).astype(F)); m = 100; xs = (np.arange(m) + .5) * 4.; W.balls(np.stack([xs, np.full(m, 33.55)], 1), 1.62, z=np.full(m, 2.75)); xs = np.arange(m + 1) * 4.; [W.balls(np.stack([xs, np.full(m + 1, 33.55 + d)], 1), .42, z=np.full(m + 1, 2.8)) for d in (-.8, 0, .8)]
    return W.H
