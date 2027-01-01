#!/usr/bin/env python3
"""Sculpts the makara (crocodile-elephant sea beast) river mouth as a signed distance field and writes it for Blender to mesh.
python3 makara_sdf.py [voxel=0.05] [out.npz]     8 x 10 x 9 m, origin at the centre of the base, +z = open jaws, water channel through z."""
import numpy as np, sys, time
from scipy.ndimage import gaussian_filter
H = float(sys.argv[1]) if len(sys.argv) > 1 else .05; OUT = sys.argv[2] if len(sys.argv) > 2 else '/tmp/claude-0/s/735038816255/scratchpad/kit-baori/makara.npz'
x = np.arange(-2 * H, 4.15, H, dtype=np.float32); y = np.arange(-.3, 10.15, H, dtype=np.float32); z = np.arange(-4.7, 4.75, H, dtype=np.float32); T0 = time.time()
X, Y, Z = np.meshgrid(x, y, z, indexing='ij'); AX = np.abs(X)
def smin(a, b, k): h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b + (a - b) * h - k * h * (1 - h)
def smax(a, b, k): return -smin(-a, -b, k)
def ell(c, r, P=None): px, py, pz = P if P else (AX, Y, Z); a = np.sqrt(((px - c[0]) / r[0]) ** 2 + ((py - c[1]) / r[1]) ** 2 + ((pz - c[2]) / r[2]) ** 2); b = np.sqrt(((px - c[0]) / r[0] ** 2) ** 2 + ((py - c[1]) / r[1] ** 2) ** 2 + ((pz - c[2]) / r[2] ** 2) ** 2); return a * (a - 1) / np.maximum(b, 1e-6)
def spline(P, n):
    P = np.asarray(P, float); m = len(P); t = np.linspace(0, m - 1, n); i = np.clip(t.astype(int), 0, m - 2); f = (t - i)[:, None]; g = lambda k: P[np.clip(k, 0, m - 1)]
    a, b, c, d = g(i - 1), g(i), g(i + 1), g(i + 2); return .5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f ** 2 + (3 * b - a - 3 * c + d) * f ** 3)
def chain(P, n=24, sx=1., pad=1.2, want=False):
    """round cone chain through [x,y,z,r]; returns (slices, distance[, arc length])"""
    Q = spline(P, n) if len(P) > 2 else np.asarray(P, float); R = Q[:, 3]; lo = (Q[:, :3] - R[:, None]).min(0) - pad; hi = (Q[:, :3] + R[:, None]).max(0) + pad; lo[0] *= sx if lo[0] < 0 else 1; hi[0] *= sx
    s = tuple(slice(max(0, np.searchsorted(a, l) - 1), np.searchsorted(a, h) + 1) for a, l, h in zip((x, y, z), lo, hi)); px, py, pz = AX[s] / sx, Y[s], Z[s]; best = np.full(px.shape, 1e3, np.float32); arc = np.zeros_like(best); L = 0.
    for a, b in zip(Q[:-1], Q[1:]):
        d = b[:3] - a[:3]; l2 = max(d @ d, 1e-9); t = np.clip(((px - a[0]) * d[0] + (py - a[1]) * d[1] + (pz - a[2]) * d[2]) / l2, 0, 1); q = np.sqrt((px - a[0] - t * d[0]) ** 2 + (py - a[1] - t * d[1]) ** 2 + (pz - a[2] - t * d[2]) ** 2) - (a[3] + (b[3] - a[3]) * t)
        m = q < best; best = np.where(m, q, best); arc = np.where(m, L + t * l2 ** .5, arc); L += l2 ** .5
    return (s, best, arc) if want else (s, best)
D = np.full(X.shape, 1e3, np.float32)
def add(sd, k=.15, sub=False):
    global D; s, d = sd[:2]; D[s] = smax(D[s], -d, k) if sub else smin(D[s], d, k)
ALL = (slice(None),) * 3
def tooth(p, q, r, k=.05, bend=(0, 0, 0)): m = [(a + b) / 2 + c for a, b, c in zip(p, q, bend)]; add(chain([[*p, r], [*m, r * .72], [*q, .02]], 7, pad=.35), k)
# --- masses
bx = lambda c, h, r: (lambda q: np.sqrt(np.maximum(q[0], 0) ** 2 + np.maximum(q[1], 0) ** 2 + np.maximum(q[2], 0) ** 2) + np.minimum(np.maximum(np.maximum(q[0], q[1]), q[2]), 0) - r)([np.abs(p - a) - b + r for p, a, b in zip((AX, Y, Z), c, h)])
D = bx((0, 3.6, -3.2), (2.9, 3.9, 1.3), .7).astype(np.float32)                                             # neck block that runs into the rock
D = smin(D, ell((0, 6.1, -1.0), (2.3, 1.65, 2.35)), .5)                                                      # cranium
add(chain([(0, 5.95, -.2, 1.5), (0, 5.95, 1.3, 1.25), (0, 6.2, 2.5, .98), (0, 6.6, 3.2, .80)], 16, sx=1.32), .45)     # crocodile snout, broad
s, d, arc = chain([(0, 6.4, 2.7, .86), (0, 6.95, 3.5, .74), (0, 7.8, 3.86, .60), (0, 8.7, 3.65, .49), (0, 9.2, 2.98, .40), (0, 8.98, 2.32, .33), (0, 8.46, 2.18, .27), (0, 8.14, 2.5, .23), (0, 8.28, 2.8, .17)], 40, want=True)  # the elephant trunk curls up and in
w = np.clip((arc - .5) / .6, 0, 1); add((s, d - w * .11 * (np.abs(np.sin(np.pi * arc / .34)) ** .45 - .6)), .28)
D = smin(D, ell((2.05, 3.9, -1.5), (1.15, 1.7, 1.4)), .4)                                                   # jaw muscle
add(chain([(1.95, 5.0, -1.4, .5), (1.98, 4.95, .2, .46), (1.72, 5.15, 1.6, .38), (1.18, 5.6, 2.75, .32), (.45, 5.85, 3.45, .28)], 24), .2)  # upper lip
add(chain([(2.2, 5.45, -1.3, .16), (2.18, 5.42, .2, .15), (1.9, 5.62, 1.6, .13), (1.33, 6.05, 2.75, .12)], 24, pad=.5), .06)           # second lip roll
# --- lower jaw: a long tapering trough
w_ = 2.25 - .95 * np.clip((Z + 1.6) / 5.9, 0, 1) ** 1.3; top = 1.55 + .28 * np.clip((Z - 2.2) / 2, 0, 1) ** 2 + .3 * np.clip((-.6 - Z) / 2, 0, 1); q = smax(smax(AX - w_, Y - top, .35), smax(Z - 4.12, -(Z + 3.2), .3), .5); q = smax(q, -(Y + .3), .1); D = smin(D, q * .9, .35)
add(chain([(2.12, 1.75, -1.5, .3), (2.0, 1.62, .3, .29), (1.78, 1.6, 1.9, .27), (1.45, 1.78, 3.3, .25), (.95, 1.95, 4.0, .23), (.4, 1.95, 4.2, .22)], 26), .14)
add(chain([(2.36, 1.12, -1.2, .15), (2.25, 1.02, .4, .15), (2.0, 1.0, 2.0, .14), (1.6, 1.12, 3.4, .13), (.9, 1.2, 4.14, .12), (0, 1.2, 4.25, .12)], 26, pad=.5), .06)
peri = np.where(Z > 3.55 - .0 * AX, AX, 1.3 + (3.9 - Z)); pp = np.abs(np.mod(peri / .52, 1) - .5) * 2; hgt = np.clip(Y / .92, 0, 1); petl = np.clip((np.sqrt(np.clip(1 - (hgt * .98) ** 2.2, 0, 1)) - pp) / .22, 0, 1); D -= (.11 * petl * (Y < .95) * (np.abs(D) < .4) * (Z > -1.6)).astype(np.float32)
# --- the open mouth and the water channel
C = chain([(0, 3.35, -2.7, 1.2), (0, 3.2, -1.6, 1.34), (0, 3.25, .2, 1.52), (0, 3.55, 2.4, 1.72), (0, 3.95, 5.0, 2.1)], 20, sx=1.12, pad=2.); add((C[0], C[1]), .22, True)
g = smax(smax(AX - .98, -(Y - .78), .3), np.maximum(Y - 2.6, -3.7 - Z), .1); D = smax(D, -g, .16)
D = smin(D, smax(smax(ell((0, 1.05, .8), (.55, .34, 3.1)) * 1, -(Y - .6), .1), Z - 3.6, .2), .15) if False else D
# palate ridges
r = np.exp(-((Y - 4.9) / .8) ** 2) * (AX < 1.5) * (Z < 3) * (Z > -3); D += (.05 * r * np.sin(Z * 9.)).astype(np.float32) * (np.abs(D) < .5)
# --- teeth
lip = spline([(1.92, 4.72, -1.0), (1.93, 4.62, .2), (1.68, 4.86, 1.5), (1.2, 5.28, 2.6), (.62, 5.55, 3.25)], 60)
for i, t in enumerate(np.linspace(.03, .97, 8)):
    p = lip[int(t * 59)]; L = (.62, .78, .95, .72, .9, .66, .8, .55)[i]; tooth(p + [-.04, .12, 0], p + [-.02, -L, .10], .21 if i % 2 == 0 else .18, bend=(.05, 0, .03))
lo = spline([(1.98, 1.8, -.7), (1.86, 1.75, .8), (1.58, 1.8, 2.3), (1.18, 1.98, 3.5), (.66, 2.05, 4.02)], 60)
for i, t in enumerate(np.linspace(.04, .78, 6)):
    p = lo[int(t * 59)]; L = (.5, .62, .55, .8, .6, .95, .55)[i]; tooth(p - [0, .1, 0], p + [-.03, L, .06], .19, bend=(.06, 0, .02))
add(chain([(1.35, 5.55, 2.35, .30), (1.75, 5.15, 3.0, .27), (2.12, 5.35, 3.62, .22), (2.22, 6.05, 3.95, .15), (2.08, 6.7, 3.98, .05)], 18, pad=.5), .08)  # tusk
add(chain([(1.28, 5.62, 2.3, .40), (1.6, 5.32, 2.72, .36)], 4, pad=.5), .06)                                                           # tusk collar
# --- eyes
ec = np.array([1.82, 6.95, 1.05]); dirv = np.array([.46, .10, .88]); dirv /= np.linalg.norm(dirv)
dx, dy, dz = AX - ec[0], Y - ec[1], Z - ec[2]; rr = np.sqrt(dx ** 2 + dy ** 2 + dz ** 2); al = (dx * dirv[0] + dy * dirv[1] + dz * dirv[2]); rad = np.sqrt(np.maximum(rr ** 2 - al ** 2, 0))
D = smin(D, rr - .84, .20); D = smax(D, -np.maximum(.20 - al, rr - 1.3), .02)                                # socket
sd = np.array([dirv[2], 0, -dirv[0]]); lu = dx * sd[0] + dz * sd[2]; lv = dy - al * dirv[1]                       # along and across the lids
ball = rr - .70 + .07 * np.clip(1 - np.abs(rad - .33) / .045, 0, 1) * (al > 0) + .16 * np.clip((.16 - rad) / .04, 0, 1) * (al > 0); D = np.minimum(D, ball)
lid = lambda e, o: np.abs(np.abs(lv + .06 * lu) - e * np.sqrt(np.clip(1 - (lu / (o * 1.02)) ** 2, 0, 1)) - .0) 
for e, o, t, w0 in ((.50, .86, .085, .74), (.70, 1.06, .07, .80)): D = smin(D, smax(np.sqrt(np.minimum(lid(e, o), 9) ** 2 + (rr - w0) ** 2) - t, np.maximum(np.abs(lu) - o, -al - .1), .03), .03)
# --- brow: flame scrolls sweeping back to horns
add(chain([(.55, 7.35, 1.75, .20), (1.15, 8.0, 1.6, .28), (2.05, 8.2, 1.0, .32), (2.8, 8.05, -.05, .29), (3.05, 8.35, -1.1, .22), (3.12, 8.95, -1.5, .13), (2.9, 9.3, -1.55, .05)], 26), .10)
add(chain([(.75, 7.75, 1.15, .14), (1.35, 8.42, .75, .22), (1.95, 8.65, -.05, .2), (2.2, 8.95, -.75, .13), (2.05, 9.35, -.9, .05)], 20, pad=.6), .08)
# --- ears: grooved leaves
E1 = np.array([[2.45, 6.45, -.85], [3.75, 7.35, -1.7]]); ax_ = E1[1] - E1[0]; Ln = np.linalg.norm(ax_); ax_ /= Ln; nn = np.cross(ax_, [0, 1, 0.]); nn = np.cross(ax_, nn) * 0 + np.array([.35, -.1, .93]); nn -= ax_ * (nn @ ax_); nn /= np.linalg.norm(nn); bb = np.cross(nn, ax_)
px, py, pz = AX - E1[0, 0], Y - E1[0, 1], Z - E1[0, 2]; u = (px * ax_[0] + py * ax_[1] + pz * ax_[2]) / Ln; v = px * bb[0] + py * bb[1] + pz * bb[2]; n = px * nn[0] + py * nn[1] + pz * nn[2]; wd = .78 * np.sin(np.pi * np.clip(u * .92 + .08, 0, 1) ** .75) + .02; 
ear = smax(smax(np.abs(v) - wd, np.abs(n + .35 * (v / .8) ** 2 - .1) - .13, .1), np.maximum(-u - .1, u - 1) * Ln, .08) + .035 * np.cos(v / wd * 9) * (np.abs(v) < wd); D = smin(D, ear * .8, .12)
s_, d_, arc_ = chain([(1.02, 6.95, .9, .10), (.98, 6.98, 1.8, .10), (.78, 7.02, 2.6, .10), (.55, 7.1, 3.1, .08)], 16, pad=.5, want=True); add((s_, d_ - .05 * np.cos(arc_ * 2 * np.pi / .24)), .05)
s_, d_, arc_ = chain([(0, 7.18, 1.9, .10), (0, 7.12, 2.5, .10), (0, 7.3, 3.0, .08)], 10, pad=.5, want=True); add((s_, d_ - .045 * np.cos(arc_ * 2 * np.pi / .24)), .05)
# --- forehead lotus jewel
c0 = np.array([0, 7.42, 1.35]); jn = np.array([0, .80, .60]); px, py, pz = X - c0[0], Y - c0[1], Z - c0[2]; al = py * jn[1] + pz * jn[2]; ra = np.sqrt(np.maximum(px ** 2 + py ** 2 + pz ** 2 - al ** 2, 0)); th = np.arctan2(px, py * jn[2] - pz * jn[1])
pet = .62 * (.80 + .20 * np.abs(np.cos(th * 4)) ** .6); D = smin(D, smax(ra - pet, np.abs(al) - .15 - .05 * np.cos(ra * 12), .06), .05); D = smin(D, np.sqrt(ra ** 2 + (al - .16) ** 2) - .24, .03)
add(chain([(0, 7.75, .75, .16), (0, 8.05, -.2, .24), (0, 8.0, -1.4, .26), (0, 7.85, -2.6, .24)], 14, pad=.6), .12)   # crest
for i in range(5): t = i / 4; tooth((0, 7.95 - .05 * t, .25 - 2.4 * t), (0, 8.75 + .35 * np.sin(t * 2.4), -.15 - 2.6 * t), .24, .08)
# --- flaming collar (prabhavali): lobed scrolls framing the head
ex, ey = X / 3.72, (Y - 4.35) / 4.75; th = np.arctan2(ex, ey); R = np.sqrt(ex ** 2 + ey ** 2); lob = np.abs(np.cos(th * 9.5 + .25 * np.sin(R * 6))) ** .55; edge = (R - (.90 + .115 * lob)) * 3.75
curl = .16 * np.cos((R - .84) * 30 + 2.6 * np.abs(np.sin(th * 9.5))) + .10 * np.clip(1 - np.abs(np.sin(th * 9.5)) / .12, 0, 1) * np.clip((R - .74) / .08, 0, 1); col = smax(edge, np.abs(Z + 2.75) - .42 - curl, .12); col = smax(col, -(Y + .3), .05); D = smin(D, col * .85, .10)
bead = np.sqrt(((R - .755) * 3.9) ** 2 + (np.mod(th * 3.75 * .755 + .11, .22) - .11) ** 2 + (Z + 2.28) ** 2) - .125; D = smin(D, bead * .8, .03)
D = smin(D, smax(np.abs(R - .815) * 3.9 - .07, np.abs(Z + 2.33) - .10, .05), .04)
# --- cheek spiral (the makara's volute)
cc = np.array([3.02, 3.75, -1.15]); dy, dz = Y - cc[1], Z - cc[2]; rs = np.sqrt(dy ** 2 + dz ** 2); an = np.arctan2(dy, dz); sp = np.cos(2 * np.pi * rs / .40 - an); m = np.clip((1.12 - rs) / .12, 0, 1) * (AX > 1.9); D -= (.12 * m * np.sign(sp) * np.abs(sp) ** .6 * np.clip(1 - np.abs(D) / .5, 0, 1)).astype(np.float32)
# --- scales on neck and skull, overlapping rows
near = np.abs(D) < .4; th = np.arctan2(AX, Y - 4.6); su = th * 3.1 / .46; sv = Z / .38; row = np.floor(sv); fv = sv - row; fu = np.mod(su + .5 * np.mod(row, 2), 1) - .5; sc = np.sqrt((fu * 1.05) ** 2 + ((fv - .15) * .9) ** 2); sm = np.clip((Y - 5.3) / .5, 0, 1) * np.clip((-.1 - Z) / .5, 0, 1) * np.clip((Z + 2.3) / .2, 0, 1)
D -= (.15 * sm * np.clip(1.15 - sc * 1.7, 0, 1) * near).astype(np.float32)
sm = np.clip((Z - .2) / .5, 0, 1) * np.clip((2.6 - Z) / .5, 0, 1) * np.clip((Y - 5.7) / .4, 0, 1) * np.clip((1.45 - AX) / .3, 0, 1); su, sv = AX / .30, Z / .30; row = np.floor(sv); fu = np.mod(su + .5 * np.mod(row, 2), 1) - .5; fv = sv - row - .5; D -= (.09 * sm * near * np.clip(1.2 - np.sqrt(fu ** 2 + fv ** 2) * 2.4, 0, 1)).astype(np.float32)
s_, d_, arc_ = chain([(2.40, 1.0, -1.1, .15), (2.33, .92, .4, .15), (2.08, .90, 2.0, .14), (1.68, 1.0, 3.4, .13), (.95, 1.08, 4.12, .12), (0, 1.08, 4.24, .12)], 30, pad=.5, want=True); add((s_, d_ + .09 - .10 * np.abs(np.cos(arc_ * np.pi / .27)) ** .6), .02)
# --- mirror to the full width, then age it
full = lambda A: np.concatenate([A[:1:-1][:-1], A[2:]], 0)
D = full(D); xs = np.concatenate([-x[:1:-1][:-1], x[2:]]); print('sdf', D.shape, f'{time.time() - T0:.1f}s', flush=True)
rng = np.random.default_rng(4)
def nz(scale, seed): r = np.random.default_rng(seed); g = r.standard_normal([int(np.ceil((n * H) / scale)) + 4 for n in D.shape]).astype(np.float32); from scipy.ndimage import zoom; k = scale / H; q = zoom(g, k, order=1, grid_mode=False, prefilter=False); q = q[:D.shape[0], :D.shape[1], :D.shape[2]]; q = gaussian_filter(q, k * .28); return q / q.std()
n1, n2 = nz(1.4, 1), nz(.42, 2); XX, YY, ZZ = np.meshgrid(xs, y, z, indexing='ij', sparse=True)
D += .022 * n1 + .006 * n2; cr = np.abs(nz(1.9, 7) + .25 * n2); D += .07 * np.clip(1 - cr / .05, 0, 1) * (nz(3., 9) > .2)   # weather and a few cracks
edge = np.clip((gaussian_filter(D, .14 / H) - D - .012) / .05, 0, 1); n3, n4 = nz(.30, 21), nz(.16, 22); D += edge * .11 * np.clip(n3 - .75, 0, 1.2) + .005 * n4 + .004 * np.sin((YY * 1. + XX * .22 + ZZ * .12 + .10 * n1) * 2 * np.pi / .31) * np.clip(.4 + .6 * nz(2., 23), 0, 1)
D = smax(D, -(np.sqrt((XX + 2.35) ** 2 + (YY - 6.6) ** 2 + (ZZ - 4.1) ** 2) - .62), .05)                       # one tusk is broken
D = smax(D, (XX * .75 + YY * .55 - ZZ * .1) - 7.35 + .06 * n2, .05); D = smax(D, -(YY + .0), .02) if False else D  # ear tip knocked off
D = np.maximum(D, np.maximum(np.abs(XX) - 3.99, np.maximum(-4.48 - ZZ, np.maximum(ZZ - 4.48, np.maximum(-.02 - YY, YY - 9.98)))))
f = gaussian_filter(D, .45); curv = gaussian_filter(D, .1 / H) - D; big = gaussian_filter(D, .32 / H) - D                 # + = convex ridge
np.savez(OUT, sdf=f.astype(np.float32), curv=curv.astype(np.float16), big=big.astype(np.float16), origin=np.array([xs[0], y[0], z[0]]), h=H); print('saved', OUT, f'{time.time() - T0:.1f}s')
