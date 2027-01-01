"""Vritra's head, sculpted as a distance volume with pipeline/statues/clay.py.   python sculpt_head.py out.npz h [preview.png] [views]
Head space: metres, origin at the nape (s = 0 of the body), +Z forward, +Y up. Sculpted with the jaw hanging open by OPEN degrees so that the inside of the mouth is real surface.
Saves D (whole head), W (jaw weight volume, coarse), seeds of the plates, and the numbers head.js needs."""
import sys, os, math, numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../../../pipeline/statues'))
from clay import *
from scipy.spatial import cKDTree
OPEN = 26.; HINGE = np.array([0, -.35, 1.05]); EYE = np.array([1.50, 1.02, 3.42]); ER = .47
T = np.linspace
def sym(f):
    for s in (1, -1): f(s)
def ry(P, s): P = np.array(P, float); P[..., 0] *= s; return P

def skull(v):
    v.ell((0, .42, 1.3), (2.10, 1.62, 2.7), k=.3)                                                                   # cranium
    v.ell((0, .20, -.6), (2.30, 2.12, 2.0), k=.6)                                                                   # nape, swelling into the neck
    P = spline([(0, .62, 2.6), (0, .66, 4.3), (0, .42, 6.2), (0, .10, 7.9)], 30); v.stroke(P, [1.78, 1.42, 1.16, .82], [1.02, .82, .66, .50], (0, 1, 0), k=.5)
    v.ell((0, .12, 8.02), (.86, .56, .62), k=.35)                                                                   # muzzle
    P = spline([(0, 1.62, 3.6), (0, 1.40, 4.8), (0, 1.06, 6.3), (0, .72, 7.7)], 24); v.stroke(P, [.36, .30, .27, .30], [.30, .22, .20, .18], (0, 1, 0), k=.35)  # ridge of the nose
    def half(s):
        v.ell(ry((1.42, .02, .9), s), (1.16, 1.30, 2.0), k=.45, R=rot((0, 1, 0), 8 * s))                           # jaw muscle
        P = spline(ry([(.34, 1.86, 4.72), (.98, 1.98, 4.18), (1.72, 1.74, 3.35), (2.18, 1.22, 2.25), (2.22, .72, 1.2)], s), 40)          # brow: highest between the eyes, falling outward. That slope is grief
        v.stroke(P, [.24, .42, .50, .42, .20], [.22, .34, .40, .34, .2], unit((s * .3, 1, .1)), k=.22)
        P = spline(ry([(.86, 1.30, 4.55), (1.10, .62, 4.45), (1.72, .20, 3.55), (2.02, .28, 2.3)], s), 30); v.stroke(P, [.18, .24, .32, .26], None, k=.30)   # cheekbone under the eye
        P = spline(ry([(.42, .82, 7.8), (.80, .72, 6.6), (1.10, .66, 5.4)], s), 20); v.stroke(P, [.20, .26, .12], None, k=.25)            # canthal ridge
        v.ell(ry((.50, .52, 8.12), s), (.34, .30, .34), k=.16)                                                                            # nostril pad
        P = spline(ry([(.10, -.32, 8.52), (.62, -.34, 8.18), (.98, -.36, 7.2), (1.34, -.44, 5.6), (1.66, -.60, 4.0), (1.86, -.86, 2.6)], s), 50)  # upper lip: long, and turned down at the corner
        v.stroke(P, [.20, .24, .24, .26, .28, .22], [.20, .24, .26, .28, .30, .22], k=.16)
    sym(half); v.ell((0, -1.45, .5), (1.75, 1.35, 1.9), k=.6)                                                       # gullet
    def eye(s):
        c = ry(EYE, s); v.ell(c + ry((.12, .0, .04), s), (.66, .56, .78), k=.16, op=CUT)
        for (dy, r, k) in ((.0, .60, .08),): v.ell(c + ry((-.20, dy, 0), s), (r * .8, r, r * 1.1), k=k)
        v.ell(c, ER + .015, k=.02, op=CUT)
        P = np.array([c + ry((.10 + .30 * math.sin(a) ** 2, .50 * math.sin(a) - .05, .74 * math.cos(a)), s) for a in T(math.pi * 1.02, math.pi * 2.0, 20)]); v.stroke(P, [.07, .15, .17, .12, .06], None, k=.08)  # lower lid: a heavy bag
        P = np.array([c + ry((.06 + .22 * math.sin(a) ** 2, .62 * math.sin(a) - .28, .86 * math.cos(a)), s) for a in T(math.pi * 1.08, math.pi * 1.92, 20)]); v.stroke(P, [.02, .10, .12, .08, .02], None, k=.10)
        P = spline(ry([(1.46, .42, 4.1), (1.62, -.02, 4.42), (1.55, -.5, 4.5), (1.56, -.8, 4.55)], s), 24); v.stroke(P, [.05, .09, .08, .05], None, k=.07, op=CUT)       # where tears have run for an age
        P = spline(ry([(1.86, .40, 3.3), (2.0, -.05, 3.35), (1.86, -.55, 3.4)], s), 20); v.stroke(P, [.03, .06, .03], None, k=.06, op=CUT)
        P = spline(ry([(.40, .62, 8.52), (.56, .60, 8.26), (.70, .50, 7.86)], s), 12); v.stroke(P, [.07, .15, .10], [.05, .10, .07], (0, 1, 0), k=.08, op=CUT)       # nostril
        P = spline(ry([(.30, .80, 8.36), (.56, .86, 8.10), (.78, .74, 7.74)], s), 12); v.stroke(P, [.05, .09, .04], None, k=.08)
        v.stroke(spline(ry([(.52, .12, 8.0), (.78, .10, 7.0), (1.02, .06, 5.7), (1.30, .02, 4.5)], s), 24), [.30, .42, .46, .40], [.34, .42, .46, .44], k=.22)                          # flesh between nose and lip
        # folds of old skin on the cheek and the temple
        for i, (a, b) in enumerate((((2.02, .55, 2.5), (1.98, -.55, 2.1)), ((2.10, .5, 1.9), (2.14, -.62, 1.45)), ((2.10, .5, 1.2), (2.2, -.6, .75)))): v.stroke(spline(ry([a, np.add(a, b) / 2 + (.16, 0, .16), b], s), 12), [.02, .07, .02], None, k=.10, op=CUT)
    sym(eye); [v.ell((s * .62, 1.42, 4.35), (.34, .30, .50), k=.2) for s in (1, -1)]
    # palate: a long vault, ribbed, running back into the throat
    v.field(lambda X, Y, Z: np.sqrt((X / (1.02 - .42 * ss(3.5, 8.2, Z) + .12 * ss(2.5, 0, Z))) ** 2 + ((Y + .75) / (.62 + .30 * ss(3, .5, Z))) ** 2 + (np.maximum(np.abs(Z - 3.4) - 4.1, 0) / .55) ** 2) * .62 - .62, (-1.7, -2.2, -1.6), (1.7, .8, 8.6), k=.18, op=CUT)
    for i in range(13): z = 7.3 - i * .52; w = 1.02 - .42 * float(ss(3.5, 8.2, z)); a = T(-1.25, 1.25, 22); y = .62 + .30 * float(ss(3, .5, z)); v.stroke(np.stack([np.sin(a) * w * .98, -.75 + np.cos(a) * y * .98, z - .28 * np.cos(a) * 1.2 + .1], 1), .055, None, k=.09)

def horn(v, s, cut=1.):
    P = spline(ry([(1.02, 1.55, 2.55), (1.55, 2.35, 2.05), (2.35, 3.05, 1.0), (3.15, 3.42, -.6), (3.66, 3.72, -2.3), (3.70, 4.22, -3.9)], s), 160); n = len(P); t = T(0, 1, n); m = max(4, int(n * cut)); L = t * 9.4
    w = .60 * (1 - t) ** .72 + .035; ring = np.abs(np.sin(L * (2.6 + 2.2 * t) + .6 * np.sin(L * 1.7))) ** .7; w = w * (.84 + .22 * ring * (1 - t * .6)); N = np.gradient(P, axis=0); N = np.cross(N, (0, 1, 0)); N /= np.linalg.norm(N, axis=1, keepdims=True)
    v.stroke(P[:m], w[:m], w[:m] * .82, N[:m], k=.05); c = P[0] + ry((.02, .12, 0), s); v.ell(c + ry((.12, .1, -.05), s), (.78, .42, .78), k=.30)
    if cut < 1: q = P[m - 1]; [v.ell(q + d, r, k=.03, op=CUT) for d, r in ((ry((.12, .20, -.10), s), .22), (ry((-.12, .05, -.16), s), .20), (ry((.02, -.18, -.18), s), .17))]
    return P[:m], w[:m]

def crest(v):
    for i in range(9): z = 3.1 - i * .62; h = .42 + .85 * math.exp(-((i - 5) / 3.) ** 2); y = 1.86 + .10 * math.sin(i) - .012 * i * i; r = .40 - .012 * i; v.stroke(spline([(0, y - .3, z + .12), (.03 * (-1) ** i, y + h * .5, z - .12), (0, y + h, z - .55)], 14), [r, r * .7, .05], [r * .55, r * .36, .03], (1, 0, 0), k=.10)
    def f(s):
        for i, (a, l, r) in enumerate((((2.12, .30, .55), 1.15, .30), ((2.20, -.42, .60), 1.45, .33), ((1.96, -1.10, .80), 1.05, .27), ((2.05, .98, .75), .85, .24))): a = np.array(a); d = unit((.62, .12 - .2 * (i - 1), -1.)); v.stroke(ry(spline([a - d * .4, a + d * l * .5 + (0, .04, 0), a + d * l + (.0, .16, 0)], 14), s), [r, r * .72, .05], None, k=.16)
        for i in range(6): t = i / 5; a = np.array([.60 + 1.35 * t, 2.10 - .50 * t * t, 4.35 - 2.2 * t]); d = unit((.35 + .3 * t, .75 - .3 * t, -.75)); l = .34 + .34 * math.sin(math.pi * t); v.stroke(ry(spline([a - d * .2, a + d * l * .6, a + d * l + (0, .05, 0)], 10), s), [.17, .12, .03], None, k=.10)   # thorns on the brow
    sym(f)

def jaw(v):
    P = spline([(0, -1.05, .9), (0, -1.10, 3.0), (0, -1.02, 5.2), (0, -.86, 7.4)], 30); v.stroke(P, [1.62, 1.46, 1.12, .66], [.72, .66, .52, .36], (0, 1, 0), k=.3); v.ell((0, -1.45, 1.9), (1.45, .80, 2.3), k=.5); v.ell((0, -.84, 7.62), (.66, .36, .52), k=.25)
    def half(s):
        P = spline(ry([(.10, -.60, 8.12), (.56, -.60, 7.80), (.88, -.62, 6.9), (1.24, -.70, 5.4), (1.56, -.84, 3.9), (1.80, -1.00, 2.5), (1.86, -.9, 1.2)], s), 50); v.stroke(P, [.18, .22, .22, .25, .28, .30, .30], [.20, .22, .24, .26, .30, .36, .4], k=.16)
        v.ell(ry((1.42, -.75, 1.3), s), (.72, .72, 1.3), k=.3)
        P = spline(ry([(.30, -1.18, 7.5), (.62, -1.40, 5.6), (.92, -1.56, 3.6), (1.1, -1.5, 1.6)], s), 30); v.stroke(P, [.10, .17, .22, .12], None, k=.22)   # keels under the jaw
    sym(half)
    v.field(lambda X, Y, Z: np.sqrt((X / (.98 - .42 * ss(3.2, 7.6, Z) + .06 * ss(2.5, 0, Z))) ** 2 + ((Y + .42) / .52) ** 2 + (np.maximum(np.abs(Z - 3.0) - 4.0, 0) / .5) ** 2) * .55 - .55, (-1.6, -1.6, -1.8), (1.6, .4, 8.2), k=.14, op=CUT)
    v.stroke(spline([(0, -1.02, .4), (0, -.92, 2.6), (0, -.90, 4.6), (0, -.95, 6.2)], 20), [.62, .60, .46, .20], [.20, .18, .14, .08], (0, 1, 0), k=.10)                               # the tongue's bed
    v.stroke(spline([(0, -.70, 1.5), (0, -.68, 4), (0, -.80, 6.1)], 14), [.02, .045, .02], None, k=.04, op=CUT)
    r = np.random.default_rng(5)                                                                                                                                                      # stone that has dripped from his chin since before there were rivers to blame him for
    for i in range(17): s = -1 if i % 2 else 1; t = r.random(); z = 7.7 - 5.2 * t; x = s * (.12 + .75 * t + .25 * r.random()) * (.2 if i < 3 else 1); l = (.45 + .95 * r.random()) * (1.35 if i < 3 else 1) * (1 - .35 * t); rr = .12 + .07 * r.random(); y = -1.12 - .30 * float(ss(0, 1, t)); v.stroke(spline([(x, y + .15, z), (x * 1.02, y - l * .5, z - .10 * l), (x * 1.0, y - l, z - .26 * l)], 14), [rr * 1.8, rr * .9, .04], None, k=.14)

def tooth(v, p, d, l, r, bend=(0, 0, -.18), k=.035): p = np.array(p, float); d = unit(d); b = np.array(bend) * l; v.stroke(spline([p - d * .16, p + d * l * .35 + b * .15, p + d * l * .72 + b * .55, p + d * l + b], 24), [r * 1.05, r, r * .62, .012], None, k=k)
def teeth_up(v):
    def f(s):
        tooth(v, ry((.74, -.42, 6.95), s), (s * .10, -1, .10), 2.05, .255, (0, .02, -.34)); v.ell(ry((.76, -.40, 6.98), s), (.34, .30, .42), k=.10)
        for i, (x, z, l) in enumerate(((.28, 8.18, .34), (.52, 7.92, .46), (1.02, 6.0, .52), (1.12, 5.5, .38), (1.22, 5.0, .44), (1.32, 4.5, .32), (1.42, 4.0, .34), (1.52, 3.5, .22))): tooth(v, ry((x, -.52 - .02 * i, z), s), (s * .06, -1, 0), l, .095 + .02 * (l > .4))
    sym(f)
def teeth_low(v):
    def f(s):
        tooth(v, ry((.46, -.52, 7.50), s), (s * .10, 1, .06), 1.05, .17, (0, 0, -.22))
        for i, (x, z, l) in enumerate(((.20, 7.82, .30), (.80, 6.6, .30), (.92, 6.1, .42), (1.04, 5.6, .34), (1.16, 5.1, .38), (1.28, 4.6, .28), (1.40, 4.1, .30), (1.50, 3.6, .2))): tooth(v, ry((x, -.60 - .03 * i, z), s), (s * .04, 1, 0), l, .085)
    sym(f)

def plates(v, regions, seed=3):
    """Head shields: seeds scattered on the surface with a local spacing, every voxel of the skin belongs to the nearest; grooves between, free edge raised towards the back."""
    rng = np.random.default_rng(seed); h = v.h; B = np.argwhere(np.abs(v.D) < h * .75); P = v.lo + B * h; N = v.normal(P); size = regions(P, N); ok = size > 0; P, size = P[ok], size[ok]
    o = rng.permutation(len(P)); P, size = P[o], size[o]; keep = np.zeros(len(P), bool); taken = {}; cell = size.max()
    # dart throwing on a hash grid
    g = np.floor(P / cell).astype(int); S = []; R = []
    for i in range(len(P)):
        c = tuple(g[i]); good = True
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for dz in (-1, 0, 1):
                    for j in taken.get((c[0] + dx, c[1] + dy, c[2] + dz), ()):
                        q = S[j]; m = (R[j] + size[i]) * .5
                        if (q[0] - P[i, 0]) ** 2 + (q[1] - P[i, 1]) ** 2 + (q[2] - P[i, 2]) ** 2 < m * m: good = False; break
                    if not good: break
                if not good: break
            if not good: break
        if good: taken.setdefault(c, []).append(len(S)); S.append(tuple(P[i])); R.append(size[i])
    S = np.array(S); R = np.array(R); print('plates', len(S)); tr = cKDTree(S); I = np.argwhere(np.abs(v.D) < h * 5); X = v.lo + I * h; d, k = tr.query(X, 3); r = R[k[:, 0]]; reg = regions(X, None); on = reg > 0
    n = v.normal(S, 3); wob = fbm_arr(X * 1.0, 3.2, 3, 7) * .30 * r; e = (d[:, 1] - d[:, 0]) * .5 + wob * .25; bump = rng.random(len(S))
    rel = X - S[k[:, 0]]; nn = n[k[:, 0]]; back = np.array([0, .10, -1.]); bt = back - nn * (nn @ back)[:, None]; bt /= np.maximum(.2, np.linalg.norm(bt, axis=1, keepdims=True)); tilt = np.clip((rel * bt).sum(1) / r, -.6, .6)
    groove = 1 - ss(0, .09 * r + .018, e); dome = ss(0, .5 * r, e); A = np.where(on, r * (.05 * dome + .15 * tilt * ss(0, .07 * r + .015, e) + .07 * (bump[k[:, 0]] - .5)) - groove * np.minimum(.03 + .055 * r, .07), 0) * np.clip(np.maximum(reg, 0) / .12, 0, 1)
    v.D[I[:, 0], I[:, 1], I[:, 2]] -= A.astype(F); return S, R

def reg(P, N):
    x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]; s = np.full(len(P), .42); s = np.where(y > 1.0, .60, s); s = np.where((z > 5.2), .36, s); e = np.sqrt(((x - EYE[0]) / 1.) ** 2 + (y - EYE[1]) ** 2 + (z - EYE[2]) ** 2); s = np.minimum(s, .10 + .30 * np.clip(e - .55, 0, 2)); s = np.where(z < .6, .52, s)
    a = math.radians(OPEN); yj = HINGE[1] + (y - HINGE[1]) * math.cos(a) + (z - HINGE[2]) * math.sin(a); zj = HINGE[2] - (y - HINGE[1]) * math.sin(a) + (z - HINGE[2]) * math.cos(a); low = y < -.45 - (z - 1.0) * .20     # closed-jaw coordinates of the lower part
    inside = np.where(low, (yj > -1.22) & (x < np.interp(zj, [1.2, 2.5, 3.9, 5.4, 6.9, 7.8, 8.1], [1.7, 1.62, 1.40, 1.08, .74, .42, .05])), (y < .3) & (x < np.interp(z, [1.2, 2.6, 4, 5.6, 7.2, 8.18, 8.5], [1.7, 1.70, 1.50, 1.18, .82, .46, .05]))) & (z > -3); s = np.where(low & (zj > 2.5), np.minimum(s, .40), s); return np.where(inside | (P[:, 2] < -2.2), -1., s)

def main(out, h, png=None, views=None):
    lo, hi = (-4.02, -4.3, -4.6), (4.02, 4.9, 9.2); v = Vol(lo, hi, h); skull(v); crest(v)
    j = Vol((-2.4, -3.4, -1.8), (2.4, 1.2, 8.8), h); jaw(j)
    # hang the jaw
    R = rot((1, 0, 0), OPEN); M = np.column_stack([R, HINGE - R @ HINGE]); sk = v.D.copy(); jw = Vol(lo, hi, h); jw.put(j, M, 1., 0.)
    # weight: which of the two a point belongs to, soft near the hinge and in the cheek
    v.merge(jw, k=.10)
    def cheek(s):                                                                                                                                                                      # skin between the jaws
        a = ry((1.72, -.52, 2.9), s); Rj = lambda p: R @ (np.array(p) - HINGE) + HINGE; b = ry(Rj((1.70, -.95, 2.9)), s) if s > 0 else ry(Rj((1.70, -.95, 2.9)), -1)
        for t in T(0, 1, 9): p = a * (1 - t) + b * t; z = 2.9 - .55 * math.sin(math.pi * t); v.stroke(spline([(s * 1.62, p[1], z + .02), (s * 1.78, p[1], z - .7), (s * 1.92, p[1] + .1, z - 1.6), (s * 1.9, p[1] + .2, z - 2.4)], 12), [.10, .20, .34, .4], [.05, .12, .22, .3], (s, 0, 0), k=.22)
    sym(cheek)
    # throat, clear all the way back
    v.stroke(spline([(0, -1.15, 3.0), (0, -.95, 1.2), (0, -.55, -.8), (0, -.25, -2.2)], 20), [.86, .96, 1.02, 1.0], [.62, .80, .92, .9], (0, 1, 0), k=.25, op=CUT)
    S, SR = plates(v, reg)
    tv = Vol(lo, hi, h); teeth_up(tv); tl = Vol((-2.4, -3.4, -1.8), (2.4, 1.2, 8.8), h); teeth_low(tl); tv.put(tl, M, 1., 0.); v.merge(tv, k=.06)
    hornL = Vol(lo, hi, h); a, wa = horn(hornL, 1); b, wb = horn(hornL, -1, .60); v.merge(hornL, k=.06)
    v.weather(amp=.035, freq=1.6, octv=6, seed=4, chip=.07, chipf=1.5, chipt=.33)
    # weights on a coarse grid
    q = 3; Ds = sk[::q, ::q, ::q]; Dj = jw.D[::q, ::q, ::q]; W = np.clip(.5 + (Ds - Dj) / 1.3, 0, 1).astype(np.float32); W = W * W * (3 - 2 * W)
    np.savez(out, D=v.D, lo=v.lo, h=v.h, W=W, wh=h * q, S=S, SR=SR, hornD=hornL.D[::q, ::q, ::q], toothD=tv.D[::q, ::q, ::q], open=OPEN, hinge=HINGE, eye=EYE, er=ER)
    if png:
        VW = [tuple(float(x) for x in w.split(':')) for w in views.split(',')] if views else [(0, 4), (38, 10), (90, 4), (25, -18)]
        w = Vol.__new__(Vol); w.D = v.D.copy(); w.lo = v.lo; w.h = v.h; w.n = v.n
        for s in (1, -1): w.ell(ry(EYE, s), ER, k=0)
        sheet(w, png, VW, (520, 520), zoom=1.25, center=(0, .3, 3.2), light=(-.45, .75, .45))
if __name__ == '__main__': a = sys.argv; main(a[1], float(a[2]), *a[3:5])
