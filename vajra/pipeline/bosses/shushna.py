"""SHUSHNA, the Parcher: a tall thing the wind carved out of a dead river's bed. Ribs like the bars of a kiln, white heat behind them, arms too long, a smooth cracked mask with one vertical slit, dead branches and reeds for a crown, a cloak of dried fishing nets.
    python shushna.py <part> out.png [h=] [views=az:el,..]"""
from orn import *
from cfg import *
import os
from numba import njit, prange
import clay
_h3, fbm = clay._h3, clay.fbm
T = np.linspace; A3 = lambda *p: np.array(p, float); both = (1, -1)
j = {k: A3(*v) for k, v in J['shushna'].items()}
def unit_rows(a): return a / np.maximum(1e-9, np.linalg.norm(a, axis=1, keepdims=True))
RIBS = [(2.655, .225, .165), (2.575, .262, .190), (2.492, .280, .205), (2.408, .278, .205), (2.326, .255, .192), (2.250, .215, .170)]                    # height at the spine, half width, depth
RH, JH = A3(.05, 2.2, -.2), A3(0, 3.0, .06)                                 # hinges: ribs (his left), jaw
KILN = (A3(0, 2.435, -.005), A3(.205, .315, .165))

@njit(fastmath=True)
def _w2(x, y, z, s):
    """distance to the nearest border of a cell pattern, 0 on the border"""
    i, j, k = int(math.floor(x)), int(math.floor(y)), int(math.floor(z)); a = 9.; b = 9.; ca = 0.
    for p in range(-1, 2):
        for q in range(-1, 2):
            for r in range(-1, 2):
                u, v, w = i + p, j + q, k + r; d = math.sqrt((u + _h3(u, v, w, s) - x) ** 2 + (v + _h3(u, v, w, s + 7) - y) ** 2 + (w + _h3(u, v, w, s + 13) - z) ** 2)
                if d < a: b = a; a = d; ca = _h3(u, v, w, s + 29)
                elif d < b: b = d
    return b - a, ca
@njit(parallel=True, fastmath=True)
def cells(P, f, s, wob):
    r = np.empty((len(P), 2), np.float32)
    for i in prange(len(P)):
        x, y, z = P[i, 0] * f, P[i, 1] * f, P[i, 2] * f; w = wob; r[i] = _w2(x + w * fbm(x * 1.3, y * 1.3, z * 1.3, 3, s + 1), y + w * fbm(x * 1.3 + 9, y * 1.3, z * 1.3, 3, s + 2), z + w * fbm(x * 1.3, y * 1.3 + 9, z * 1.3, 3, s + 3), s)
    return r
@njit(parallel=True, fastmath=True)
def _skin(D, lo, h, ax, led, ledf, crf, crw, crd, rough, seed, band):
    """Wind and drought: ledges cut across the form (sawtooth strata, tilted by noise), a net of cracks, and a sanded grain."""
    n = D.shape
    for i in prange(n[0]):
        for j in range(n[1]):
            for k in range(n[2]):
                d = D[i, j, k]
                if abs(d) > band: continue
                x, y, z = lo[0] + i * h, lo[1] + j * h, lo[2] + k * h; w = fbm(x * 2.2, y * 2.2, z * 2.2, 3, seed); t = (x * ax[0] + y * ax[1] + z * ax[2]) * ledf + w * 2.6; f = t - math.floor(t); m = .35 + .65 * min(1., max(0., .5 + 1.4 * fbm(x * 3 + 4, y * 3, z * 3, 2, seed + 5)))
                e = led * m * (f * f * (1 if f < .86 else max(0., (1 - f) / .14) ** 1.0) - .30); e += led * .30 * fbm(x * 9 + ax[0] * y * 20, y * 9 * (1 + 2 * ax[1]), z * 9, 4, seed + 11) * 1.2
                if crw > 0:
                    c, _ = _w2(x * crf + .5 * fbm(x * crf, y * crf, z * crf, 3, seed + 21), y * crf + .5 * fbm(x * crf + 9, y * crf, z * crf, 3, seed + 22), z * crf + .5 * fbm(x * crf, y * crf + 9, z * crf, 3, seed + 23), seed + 3); q = c / (crw * crf); e -= crd * math.exp(-q * q) + crd * .22 * math.exp(-(q / 3.2) ** 2)
                e += rough * fbm(x * 42, y * 42, z * 42, 3, seed + 31); D[i, j, k] = d - e
@njit(parallel=True, fastmath=True)
def cells_skin(P, crf, crw, seed):
    """the crack field of _skin, in crack widths from the middle of the nearest crack"""
    r = np.empty(len(P), np.float32)
    for i in prange(len(P)): x, y, z = P[i]; r[i] = _w2(x * crf + .5 * fbm(x * crf, y * crf, z * crf, 3, seed + 21), y * crf + .5 * fbm(x * crf + 9, y * crf, z * crf, 3, seed + 22), z * crf + .5 * fbm(x * crf, y * crf + 9, z * crf, 3, seed + 23), seed + 3)[0] / (crw * crf)
    return r
def skin(v, ax=(0, 1, 0), led=.010, ledf=11., crf=6.5, crw=.0045, crd=.016, rough=.0035, seed=1): _skin(v.D, v.lo.astype(float), v.h, np.array(ax, float), led, ledf, crf, crw, crd, rough, seed, .04); return v
def cord(v, P, r, turns, r0, k=.004, n=3, ph=0., taper=None):
    """n strands twisted round a path"""
    P = np.asarray(P, float); D = unit_rows(np.gradient(P, axis=0)); u = unit_rows(np.cross(D, [.3, .2, 1.])); w = np.cross(D, u); t = T(0, 1, len(P)); q = np.ones(len(P)) if taper is None else np.interp(t, T(0, 1, len(taper)), taper)
    for i in range(n): a = 2 * pi * (i / n + turns * t) + ph; v.stroke(P + (np.cos(a) * r * q)[:, None] * u + (np.sin(a) * r * q)[:, None] * w, r0 * q, k=k)
def shard(v, p, d, n, L, w, t, k=.01, lean=0.):
    """a slab stood up by the wind: broad foot, blade tip"""
    d, n = unit(d), unit(n); q = np.asarray(p, float) + d * (T(-.15, 1, 9)[:, None] * L) + n * (T(0, 1, 9)[:, None] ** 2 * lean * L); v.stroke(q, w * np.array([.9, 1, 1, .95, .86, .72, .54, .32, .05]), t * np.array([1.3, 1.2, 1, .9, .8, .65, .5, .3, .1]), n, k=k, sq=.3)

SK = {'trunk': ((.10, 1, .22), .0095, 13., 6.0, .0042, .016, .0035, 3), 'ribs_l': ((.2, 1, .1), .005, 26., 11., .0030, .009, .0022, 25), 'ribs_r': ((.2, 1, .1), .005, 26., 11., .0030, .009, .0022, 26), 'arm_l': ((1, .12, .2), .0070, 15., 8.0, .0036, .011, .0026, 31), 'arm_r': ((1, .12, .2), .0070, 15., 8.0, .0036, .011, .0026, 47), 'leg_l': ((.1, 1, .2), .0085, 13., 7.0, .0040, .013, .0030, 61), 'leg_r': ((.1, 1, .2), .0085, 13., 7.0, .0040, .013, .0030, 73)}       # axis of the strata, their height and rate, crack rate, width, depth, grain, seed
def trunk(h=.0050):
    v = Vol((-.66, 1.40, -.44), (.66, 3.06, .36), h); c, r = KILN
    # the kiln: a pot of baked clay, broken open in front, standing on a stem of roots
    v.ell(c, r + .020, .0); v.field(lambda X, Y, Z: -(Y - 2.70), k=.03, op=CUT) if False else None; v.ell(c, r - .004, .004, op=CUT); v.field(lambda X, Y, Z: .030 + .030 * np.sin(X * 19 + 1) + .022 * np.sin(Y * 23) + .016 * np.sin(Y * 51 + X * 30) - Z + .50 * np.maximum(0, 2.255 - Y), lo=(-.40, 2.05, -.05), hi=(.40, 2.80, .34), k=.004, op=CUT)
    sp = spline([(0, 1.72, -.10), (0, 1.90, -.055), (0, 2.08, -.115), (0, 2.30, -.190), (0, 2.52, -.195), (0, 2.70, -.140), (0, 2.84, -.060), (0, 2.96, -.020)], 60); v.stroke(sp, np.interp(T(0, 1, 61), [0, .25, .6, .85, 1], [.060, .046, .050, .050, .040]), k=.02)
    for i in range(5, 56, 4): p = sp[i]; d = unit(sp[i + 1] - sp[i - 1]); b = unit(np.cross(A3(1, 0, 0), d)); b = b if b[2] < 0 else -b; v.ell(p + b * .030, (.050, .022, .040), .012, R=np.stack([A3(1, 0, 0), d, np.cross(A3(1, 0, 0), d)], 1)); v.stroke([p + b * .04, p + b * .085 - d * .012, p + b * .125 - d * .040], (.019, .014, .004), k=.010)
    for i in range(7):                                                                            # the waist: roots twisted like a wrung cloth
        a = 2 * pi * i / 7 + .2; q = [(math.sin(a + t * 1.9) * rr, y, math.cos(a + t * 1.9) * rr * .82 + z) for t, rr, y, z in ((0, .165, 1.735, -.070), (.25, .110, 1.83, -.060), (.5, .070, 1.945, -.050), (.75, .105, 2.06, -.050), (1., .190, 2.20, -.020))]; v.stroke(spline(q, 30), (.030, .026, .022, .024, .018), k=.010)
    v.ell((0, 1.745, -.075), (.150, .095, .105), .03)
    for s in both:
        v.stroke(spline([(s * .035, 1.70, .035), (s * .115, 1.755, .030), (s * .190, 1.845, -.030), (s * .175, 1.850, -.125), (s * .070, 1.800, -.185)], 30), (.030, .040, .036, .036, .026), (.022, .026, .020, .024, .022), (0, .3, 1), k=.018); v.ell(j['thigh'] * [s, 1, 1] + (s * -.010, .030, -.02), (.082, .070, .086), .035); shard(v, (s * .195, 1.85, -.05), (s * .55, 1, -.35), (s, 0, .2), .13, .040, .016, lean=.12)
        # yoke and collar bones
        v.stroke(spline([(0, 2.690, -.125), (s * .14, 2.735, -.150), (s * .28, 2.745, -.140), (s * .375, 2.715, -.120)], 24), (.070, .078, .080, .078), (.055, .060, .066, .074), k=.02); v.stroke(spline([(s * .020, 2.700, .085), (s * .12, 2.755, .070), (s * .24, 2.775, -.010), (s * .345, 2.745, -.095)], 24), (.018, .024, .026, .034), k=.014); v.ell((s * .36, 2.715, -.120), (.092, .088, .092), .02)
        for i, (x, z) in enumerate(((.055, -.02), (.085, .015), (.10, -.07))): cord(v, spline([(s * x * 2.0, 2.745, z * 1.4 - .03), (s * x * 1.2, 2.83, z - .02), (s * x * .55, 2.93, z * .5 - .01), (s * x * .40, 3.03, z * .4)], 24), .012, 1.5, .011, n=3, ph=i)
        # slabs on the shoulders, leaning the way the wind went
        for x, z, L, w, a, b in ((.30, -.17, .30, .060, .30, -.55), (.385, -.15, .245, .056, .62, -.52), (.23, -.19, .205, .046, .10, -.62), (.425, -.105, .150, .042, 1.0, -.40)): shard(v, (s * x, 2.765, z), (s * a, 1, b), (s * .25, .35, .9), L * (1.12 if s > 0 else .92), w, .020, lean=-.14)
        v.stroke(spline([(s * .02, 2.66, .175), (s * .10, 2.705, .120), (s * .20, 2.72, .01)], 14), (.016, .020, .022), k=.012)
    v.ell((0, 2.700, -.02), (.19, .058, .125), .03); skin(v, *SK['trunk']); return v
def _rib(v, i, h):
    y, w, d = RIBS[i]; drop = .105 + .012 * i; a = np.radians(T(178, 9 + 2.2 * i, 34)); e = np.sin(a); P = np.stack([np.sin(a) * w + .004, y - drop * (1 - np.cos(pi - a)) / 2 + .012 * np.sin(a * 2), np.cos(a) * d + np.where(np.cos(a) < 0, -.020, .012)], 1); N = unit_rows(np.stack([P[:, 0] / w ** 2, 0 * a, P[:, 2] / d ** 2], 1)); t = T(0, 1, 34); return P, N, np.interp(t, [0, .12, .5, .85, 1], [.022, .026, .033, .029, .013]), np.interp(t, [0, .5, 1], [.016, .0135, .008])
def ribs_l(h=.0038, seed=5):
    v = Vol((-.05, 2.02, -.28), (.34, 2.76, .29), h); b = np.random.default_rng(seed)
    for i in range(len(RIBS)):
        P, N, W, Tt = _rib(v, i, h); P = P + b.normal(0, .004, 3); v.stroke(P, W, Tt, N, k=.008, sq=.15)
        for k in (9, 19, 27): q = P[k] + N[k] * .010; shard(v, q, N[k] * .55 + A3(0, -.3, -.8 if P[k][2] < 0 else -.3) + b.normal(0, .15, 3), A3(0, 1, 0), .035 + .03 * b.random(), .012, .008, k=.006)
    # a root has grown down through them, and what is left of the breastbone hangs from the tips
    tips = [_rib(v, i, h)[0] for i in range(6)]; v.stroke(spline([p[-1] + (0, 0, .002) for p in tips], 30), np.interp(T(0, 1, 31), [0, .5, 1], [.014, .020, .008]), (.010,), (0, 0, 1), k=.010); wv = [tips[i][16] + unit(A3(tips[i][16][0], 0, 0)) * (.018 if i % 2 else -.016) for i in range(6)]; cord(v, spline([wv[0] + (-.03, .05, -.02), *wv, wv[-1] + (-.03, -.06, .02)], 46), .008, 5, .0070, n=2); wv = [tips[i][25] + (0, 0, .014 if i % 2 else -.014) for i in range(1, 6)]; v.stroke(spline(wv, 30), .006, k=.004)
    v.stroke(spline([tuple(tips[0][0]), *[tuple(p[0]) for p in tips[1:]]], 24), .018, k=.008); skin(v, *SK['ribs_l' if seed == 5 else 'ribs_r']); return v
def ribs_r(h=.0038): v = ribs_l(h, 6); v.D = v.D[::-1].copy(); lo = v.lo.copy(); hi0 = lo[0] + (v.n[0] - 1) * v.h; v.lo = np.array([-hi0, lo[1], lo[2]]); return v
def arm(h, s, seed):
    """from the shoulder ball to the claws. Built on his left, turned over for the right."""
    import rig; R = rig.Rig('shushna'); b = np.random.default_rng(seed); g = lambda n: R.pos(n + '.L'); u, f, w = j['upper_arm'], j['forearm'], j['hand']; v = Vol((.24, 2.46, -.36), (2.60, 2.90, .14), h)
    v.ell(u + (.01, 0, 0), (.080, .078, .080), .0); P = spline([u + (-.02, 0, 0), u + (.16, .006, .004), u + (.42, -.004, -.006), f + (-.10, 0, .002), f], 40); v.stroke(P, np.interp(T(0, 1, 41), [0, .22, .6, .86, 1], [.070, .060, .044, .037, .044]), np.interp(T(0, 1, 41), [0, .22, .6, .86, 1], [.070, .068, .050, .040, .046]), (0, 1, 0), k=.015)
    for i in range(4): a = 2 * pi * i / 4 + b.random(); t = T(0, 1, 40); rr = np.interp(t, [0, .25, .7, 1], [.070, .058, .040, .034]); ang = a + t * (3.2 + b.random()); v.stroke(np.stack([u[0] - .02 + t * (f[0] - u[0] + .05), u[1] + np.sin(ang) * rr, u[2] + np.cos(ang) * rr + (f[2] - u[2]) * t], 1), np.interp(t, [0, .5, 1], [.024, .019, .013]), k=.010)
    v.ell(f, (.052, .050, .050), .015); v.stroke([f + (.01, 0, -.03), f + (-.025, .006, -.085), f + (-.085, .010, -.145)], (.032, .020, .003), (.030, .018, .003), (0, 1, 0), k=.02)                       # the elbow: a spur
    P = spline([f, f + (.10, 0, -.002), f + (.30, .003, -.006), w + (-.16, 0, 0), w], 40); v.stroke(P, np.interp(T(0, 1, 41), [0, .15, .40, .80, 1], [.042, .046, .060, .040, .034]), np.interp(T(0, 1, 41), [0, .15, .40, .80, 1], [.040, .044, .054, .034, .028]), (0, 1, 0), k=.015)
    for i in range(3): a = 2 * pi * i / 3 + b.random(); t = T(0, 1, 40); rr = np.interp(t, [0, .35, 1], [.034, .052, .026]); ang = a - t * 2.6; v.stroke(np.stack([f[0] + t * (w[0] - f[0]), f[1] + np.sin(ang) * rr * .9, f[2] + np.cos(ang) * rr + (w[2] - f[2]) * t], 1), np.interp(t, [0, .4, 1], [.013, .020, .011]), k=.010)
    for i in range(6): x = .14 + .085 * i; shard(v, f + (x, .004 * (-1) ** i, -.040), (-.62 - .05 * i, .05 * b.normal(), -1), (0, 1, .1), .150 - .014 * abs(i - 1.5) * 1.5, .030, .011, k=.012, lean=.06 * b.normal())                  # a fin of blades down the back of the forearm
    # the hand: long flat bones, longer fingers, every nail a splinter
    K = [g(f'DEF-f_{q}.01') for q in ('index', 'middle', 'ring', 'pinky')]; c = np.mean(K, 0); v.stroke([w, w * .55 + c * .45, c + (.01, .008, 0)], (.030, .052, .068), (.024, .023, .020), (0, 1, 0), k=.02)
    for q in ('index', 'middle', 'ring', 'pinky', 'thumb'):
        nm = f'DEF-{"f_" if q != "thumb" else ""}{q}'; p = [g(f'{nm}.0{i}') for i in (1, 2, 3)]; d = unit(p[2] - p[1]); L = np.linalg.norm(p[2] - p[1]); tip = p[2] + d * L * .95 + (0, -.030, 0); r0 = .0185 if q != 'thumb' else .021
        if q != 'thumb': v.stroke([w + (p[0] - w) * .2, p[0]], (.013, .0165), k=.012); v.stroke([w + (p[0] - w) * .35 + (0, .020, 0), p[0] + (0, .014, 0)], .006, k=.008)
        else: v.stroke([w + (.03, 0, .01), p[0]], (.026, .024), k=.015)
        v.stroke([p[0], p[0] * .5 + p[1] * .5, p[1]], (r0, r0 * .74, r0 * .92), k=.006); v.stroke([p[1], p[1] * .5 + p[2] * .5, p[2]], (r0 * .88, r0 * .62, r0 * .78), k=.006); v.stroke(spline([p[2], p[2] + d * L * .45 + (0, .002, 0), tip], 10), (r0 * .74, r0 * .58, r0 * .10), k=.005)
        for a in p: v.ell(a + (0, .006, 0), (r0 * 1.05, r0 * .95, r0 * 1.10), .006)
        for a, e in zip(p, p[1:] + [tip]): v.stroke([a + (0, r0 * .6, 0), a * .5 + e * .5 + (0, r0 * .62, 0), e + (0, r0 * .4, 0)], r0 * .26, k=.006)
    skin(v, *SK['arm_l' if s > 0 else 'arm_r'])
    if s < 0: v.D = v.D[::-1].copy(); hi0 = v.lo[0] + (v.n[0] - 1) * v.h; v.lo = np.array([-hi0, v.lo[1], v.lo[2]])
    return v
def leg(h, s, seed):
    b = np.random.default_rng(seed); t, k_, f, e = j['thigh'], j['shin'], j['foot'], j['toe']; v = Vol((-.04, -.03, -.34), (.40, 1.86, .46), h)
    v.ell(t, (.086, .092, .088), .0); P = spline([t + (0, .03, 0), t + (.012, -.16, .012), t + (.008, -.44, .010), k_ + (0, .12, 0), k_], 40); v.stroke(P, np.interp(T(0, 1, 41), [0, .25, .65, .88, 1], [.088, .082, .056, .044, .052]), np.interp(T(0, 1, 41), [0, .25, .65, .88, 1], [.088, .094, .062, .046, .050]), (0, 0, 1), k=.02)
    for i in range(5): a = 2 * pi * i / 5 + b.random(); u = T(0, 1, 40); rr = np.interp(u, [0, .25, .7, 1], [.084, .078, .050, .040]); ang = a + u * (2.0 + b.random()); v.stroke(np.stack([t[0] + np.sin(ang) * rr, t[1] + .04 - u * (t[1] - k_[1] + .02), t[2] + np.cos(ang) * rr], 1), np.interp(u, [0, .5, 1], [.026, .020, .013]), k=.011)
    v.ell(k_, (.056, .060, .056), .015); shard(v, k_ + (0, -.085, .046), (0, 1, .10), (0, .05, 1), .235, .050, .017, k=.012, lean=.10)
    P = spline([k_, k_ + (.004, -.14, -.014), k_ + (.002, -.40, -.022), f + (0, .14, .004), f], 40); v.stroke(P, np.interp(T(0, 1, 41), [0, .18, .5, .85, 1], [.046, .054, .046, .031, .036]), np.interp(T(0, 1, 41), [0, .18, .5, .85, 1], [.046, .064, .054, .034, .038]), (0, 0, 1), k=.015); v.stroke(spline([k_ + (0, -.03, .046), k_ + (0, -.30, .040), f + (0, .10, .030)], 16), (.018, .020, .012), (.016, .018, .012), (0, 0, 1), k=.012)
    for i in range(4): a = 2 * pi * i / 4 + .5 + b.random(); u = T(0, 1, 36); rr = np.interp(u, [0, .3, 1], [.040, .054, .028]); ang = a - u * 2.2; v.stroke(np.stack([k_[0] + np.sin(ang) * rr * .9, k_[1] - u * (k_[1] - f[1]), k_[2] - .012 + np.cos(ang) * rr + (f[2] - k_[2]) * u], 1), np.interp(u, [0, .4, 1], [.014, .019, .011]), k=.010)
    for i in range(5): y = k_[1] - .15 - .105 * i; shard(v, (k_[0], y, -.055 - .012 * i), (.06 * b.normal(), .50 + .06 * i, -1), (1, 0, 0), .145 - .014 * i, .032, .011, k=.012, lean=.06 * b.normal())
    # a foot like the foot of a dead tree
    v.ell(f, (.046, .048, .050), .02); v.stroke(spline([f + (0, -.01, .0), f + (0, -.070, .085), f + (0, -.115, .19), e + (0, .012, .03)], 20), (.044, .052, .064, .066), (.050, .040, .028, .020), (0, 1, .25), k=.02)
    for i, (x, z, r) in enumerate(((-.085, .385, .020), (-.022, .420, .022), (.045, .400, .020), (.105, .340, .017))): v.stroke(spline([(f[0] + x * .25, .085, .09), (f[0] + x * .62, .060, e[2] - .01), (f[0] + x * .86, .034 + .016, (e[2] + z) / 2 + .01), (f[0] + x, .004, z)], 18), (r * .9, r * 1.1, r, r * .22), k=.010)
    for x, z, r in ((-.055, -.155, .020), (.060, -.165, .018), (.004, -.205, .020)): v.stroke(spline([f + (x * .2, -.03, -.01), (f[0] + x * .7, .090, f[2] + z * .55), (f[0] + x, .006, f[2] + z)], 14), (r * 1.2, r, r * .25), k=.014)
    skin(v, *SK['leg_l' if s > 0 else 'leg_r']); v.field(lambda X, Y, Z: -Y, k=.004, op=AND)
    if s < 0: v.D = v.D[::-1].copy(); hi0 = v.lo[0] + (v.n[0] - 1) * v.h; v.lo = np.array([-hi0, v.lo[1], v.lo[2]])
    return v
# ---- the head
MC = A3(0, 3.135, .020)
def _mask(X, Y, Z):
    """the smooth egg of the face, long in the chin"""
    y = (Y - MC[1]) / np.where(Y > MC[1], .215, .255); w = .122 * (1 - .22 * np.clip(-y, 0, 1) ** 1.6); q = np.sqrt((X / w) ** 2 + y ** 2 + ((Z - MC[2]) / .158) ** 2); return (q - 1) * .115
def _face(v):
    v.field(_mask, k=0.); up = lambda y: (y - 3.135)
    sn = lambda P, o=0.: v.snap(np.column_stack([np.atleast_2d(P), np.full(len(np.atleast_2d(P)), .22)]), (0, 0, -1), .4) + [0, 0, o]
    for s in both: e = sn((s * .050, 3.172), .016)[0]; v.ell(e, (.036, .024, .024), .030, op=CUT); q = sn(spline([(s * .014, 3.206, 0), (s * .050, 3.224, 0), (s * .088, 3.200, 0)], 14)[:, :2]); v.stroke(q, .009, .0055, v.normal(q, 3), k=.022); q = sn((s * .056, 3.100), -.012)[0]; v.ell(q, (.030, .036, .020), .030)
    q = sn([(0, 3.215), (0, 3.150), (0, 3.096)], -.002); v.stroke(q, (.010, .009, .013), (.006, .011, .014), (0, 0, 1), k=.018); q = sn(spline([(-.032, 3.034, 0), (0, 3.028, 0), (.032, 3.034, 0)], 12)[:, :2]); v.stroke(q, .009, .006, (0, 0, 1), k=.014)
def _slit(y): return .0035 + .0105 * np.clip(np.sin(np.clip((y - 2.935) / (3.300 - 2.935), 0, 1) * pi), 0, 1) ** .8
def _seam(X): return 3.052 - .30 * np.abs(X) + .006 * np.sin(X * 90) + .004 * np.sin(X * 231 + 1)
def _mcrack(v, seed):
    n = v.n; X, Y, Z = np.meshgrid(*[v.ax(i).astype(F) for i in range(3)], indexing='ij', copy=False); m = np.abs(v.D) < .03; P = np.stack([X[m], Y[m], Z[m]], 1).astype(F); c = cells(P, 11., seed, .35)[:, 0]; g = ss(.35, .75, .5 + .8 * fbm_arr(P, 7., 3, seed + 4)); v.D[m] += (.0075 * np.exp(-(c / .030) ** 2) * g + .0012 * fbm_arr(P, 30., 3, seed + 5)).astype(v.D.dtype)
def head(h=.0030):
    v = Vol((-.22, 2.86, -.28), (.22, 3.46, .24), h); _face(v); b = Vol(v.lo, v.hi, h); b.D[:] = 9; 
    v.field(lambda X, Y, Z: np.maximum(_mask(X, Y, Z) + .020, .0 * X - 1), k=.0, op=CUT) if False else v.ell(MC + (0, -.005, -.018), (.098, .205, .142), .006, op=CUT)                       # a shell
    v.field(lambda X, Y, Z: np.maximum(np.abs(X) - _slit(Y), np.maximum(2.93 - Y, Y - 3.300)), k=.0015, op=CUT); v.field(lambda X, Y, Z: Y - _seam(X) - .0015, k=.002, op=CUT) ; v.field(lambda X, Y, Z: Z + .040 + .016 * np.sin(Y * 60) + .010 * np.sin(Y * 133), k=.004, op=CUT); _mcrack(v, 3)
    # what the mask is tied to: a knot of roots and baked mud, dark behind the face
    b.ell((0, 3.150, -.055), (.088, .165, .100), .0); b.stroke([(0, 2.93, -.03), (0, 3.05, -.045)], .050, k=.02); q = np.random.default_rng(3)
    for i in range(15): a = 2 * pi * i / 15; P = spline([(math.sin(a) * .050, 2.95, math.cos(a) * .045 - .03), (math.sin(a) * .095, 3.07, math.cos(a) * .085 - .055), (math.sin(a) * .108, 3.20, math.cos(a) * .098 - .060), (math.sin(a) * .092, 3.325, math.cos(a) * .085 - .055), (math.sin(a + .5) * .050, 3.385, math.cos(a + .5) * .045 - .055)], 20); P += q.normal(0, .003, P.shape); b.stroke(P, (.011, .015, .016, .014, .008), k=.006)
    b.field(lambda X, Y, Z: -( _mask(X, Y, Z) + .034), lo=(-.2, 2.88, -.02), hi=(.2, 3.40, .24), k=.004, op=CUT) if False else b.field(lambda X, Y, Z: .030 - Z, k=.01, op=CUT); skin(b, (0, 1, .2), .004, 24., 11., .003, .008, .0025, 9)
    for s in both:                                                                                # cords through the edge of the mask
        for y in (3.245, 3.120): b.stroke(spline([(s * .104, y, .035), (s * .122, y + .004, .010), (s * .112, y + .010, -.040), (s * .080, y + .015, -.100)], 12), .0055, k=.002); b.balls([(s * .108, y, .044)], .0095, .002)
    v.merge(b, k=.002)
    for a in np.radians(T(-96, 96, 11)): v.stroke([(math.sin(a) * .100, 3.300, math.cos(a) * .070 - .045), (math.sin(a) * .128, 3.362, math.cos(a) * .096 - .055)], (.020, .014), k=.010)                                # sockets for the branches
    return v
def jaw(h=.0028):
    v = Vol((-.16, 2.84, -.08), (.16, 3.10, .22), h); _face(v); v.ell(MC + (0, -.005, -.018), (.098, .215, .142), .005, op=CUT); v.field(lambda X, Y, Z: np.maximum(np.abs(X) - _slit(Y), 2.925 - Y), k=.0015, op=CUT); v.field(lambda X, Y, Z: _seam(X) - .004 - Y, k=.002, op=CUT); v.field(lambda X, Y, Z: Z + .004 + .010 * np.sin(Y * 70), k=.003, op=CUT); _mcrack(v, 3)
    for i, x in enumerate((-.052, -.030, .030, .052)): v.stroke([(x, 3.030, .118), (x * .98, 3.052 - .2 * abs(x), .120)], (.008, .0022), k=.003)
    return v
arm_l = lambda h=.0044: arm(h, 1, 31)
arm_r = lambda h=.0044: arm(h, -1, 47)
leg_l = lambda h=.0048: leg(h, 1, 61)
leg_r = lambda h=.0048: leg(h, -1, 73)

# ---------------------------------------------------------------------------------------------------------------- bones and weights
CH = 'abcdef'; CU = (.96, .60, .21, -.21, -.60, -.96); CV = (0., .20, .41, .62, .82)
def cloak(u, v, layer=0):
    """the hanging sheet: u -1 (his right) .. 1 (his left), v 0 shoulder .. 1 hem"""
    u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float)); a = np.abs(u); x = u * (.370 + .52 * np.maximum(v, 0) ** .72); y = 2.845 - .010 * a ** 2 - .030 * (1 - a) - v * (2.44 - .58 * a ** 2); z = -.185 - .085 * (1 - a ** 2) - .47 * v ** .9 * (1 - .42 * a ** 2) + .215 * a ** 3 * (1 - .35 * v) - .15 * (1 - a ** 2) * ss(0, .16, v) * ss(.62, .25, v)
    am = .010 + .080 * ss(.05, .9, v); ph = 2.2 * np.sin(v * 2.6 + layer * 1.7) + layer * 2.1; f = am * (np.sin(u * 15.5 + ph) * .7 + .45 * np.sin(u * 27 - ph * 1.4 + 1)); z = z + f; x = x + am * .55 * np.cos(u * 15.5 + ph); return np.stack([x, y, z - (.030 + .020 * v) * layer], -1)
def BONES(R):
    B = [('ribs_L', 'DEF-spine.002', RH), ('ribs_R', 'DEF-spine.002', RH * [-1, 1, 1]), ('jaw', 'DEF-head', JH)]
    for q in 'LR': B += [(f'stU_{q}', f'DEF-upper_arm.{q}', R.pos(f'DEF-upper_arm.{q}')), (f'stF_{q}', f'DEF-forearm.{q}', R.pos(f'DEF-forearm.{q}'))]          # leaves that carry the arm's clay: scale.x stretches it when the boss reaches
    for c, u in zip(CH, CU):
        for i, v in enumerate(CV): B.append((f'cloak_{c}_0{i + 1}', f'cloak_{c}_0{i}' if i else ('DEF-spine.003' if abs(u) < .9 else 'DEF-shoulder.L' if u > 0 else 'DEF-shoulder.R'), cloak(u, v)))
    return B
def cloak_w(u, v, R):
    W = np.zeros((len(u), len(R.names)), np.float32); cu = np.array(CU); cv = np.array([*CV, 1.02]); k = np.clip(np.searchsorted(-cu, -u) - 1, 0, 4); a = np.clip((cu[k] - u) / (cu[k] - cu[k + 1]), 0, 1); a = a * a * (3 - 2 * a); i = np.clip(np.searchsorted(cv, v, 'right') - 1, 0, 4); b = np.clip((v - cv[i]) / (cv[i + 1] - cv[i]), 0, 1); b = np.where(i < 4, ss(.35, 1, b), 0); n = np.arange(len(u))
    for dk, wk in ((0, 1 - a), (1, a)):
        for di, wi in ((0, 1 - b), (1, b)): ii = np.minimum(i + di, 4); np.add.at(W, (n, np.array([[R.ix[f'cloak_{c}_0{q + 1}'] for q in range(5)] for c in CH])[k + dk, ii]), (wk * wi).astype(np.float32))
    return W
def skin_w(n, V, side, R):
    """which bones carry a point of the body"""
    ix = lambda k: R.ix[k]; W = np.zeros((len(V), len(R.names)), np.float32); P = R.pos
    def chain(w, names, ks, t, wid):                                                               # names along a line, joints at ks, blended over +-wid
        m = len(names); q = np.ones(len(V))
        for i in range(m): up = ss(ks[i + 1] - wid[i + 1], ks[i + 1] + wid[i + 1], t) if i + 1 < m else 0 * t; W[:, ix(names[i])] += (w * q * (1 - up)).astype(np.float32); q = q * up
    sd = lambda x: '.L' if x > 0 else '.R'
    if n == 'trunk':
        y = V[:, 1]; s = np.sign(V[:, 0]); a = ss(.17, .33, np.abs(V[:, 0])) * ss(2.60, 2.69, y); th = ss(.05, .14, np.abs(V[:, 0])) * ss(1.80, 1.70, y) * .5; chain((1 - a) * (1 - th), ['DEF-hips', 'DEF-spine.001', 'DEF-spine.002', 'DEF-spine.003', 'DEF-neck', 'DEF-head'], [0, 1.94, 2.10, 2.47, 2.80, 2.95], y, [0, .07, .06, .07, .05, .05])
        for q in both: m = s == q; u = ss(.325, .43, np.abs(V[:, 0])) * ss(2.84, 2.77, y); W[m, ix('DEF-shoulder' + sd(q))] += (a * (1 - u))[m]; W[m, ix('DEF-upper_arm' + sd(q))] += (a * u)[m]; W[m, ix('DEF-thigh' + sd(q))] += th[m]
    elif n.startswith('arm'):
        q = sd(1 if n.endswith('l') else -1); x = np.abs(V[:, 0]); J0 = [P(k + '.L')[0] for k in ('DEF-upper_arm', 'DEF-forearm', 'DEF-hand')]; M = V * [1 if n.endswith('l') else -1, 1, 1]; f = ['index', 'middle', 'ring', 'pinky', 'thumb']; nm = lambda a, k: f'DEF-{"f_" if a != "thumb" else ""}{a}.0{k}'; Q = {a: [P(nm(a, k) + '.L') for k in (1, 2, 3)] for a in f}
        D = []
        for a in f: p = Q[a] + [Q[a][2] + (Q[a][2] - Q[a][1]) * .95]; D.append(np.min([_segd(M, p[i], p[i + 1]) for i in range(3)], 0))
        D = np.stack(D, 1); k = D.argmin(1); base = np.array([Q[a][0] for a in f]); dirs = np.array([unit(Q[a][1] - Q[a][0]) for a in f]); t = ((M - base[k]) * dirs[k]).sum(1); fin = ss(-.030, .012, t) * (x > J0[2] + .02); near = ss(.050, .030, D.min(1)); fin = np.where(k == 4, fin * near, fin); chain(1 - fin, ['stU_' + q[1], 'stF_' + q[1], 'DEF-hand' + q], [0, J0[1], J0[2]], x, [0, .10, .045])
        for i, a in enumerate(f):
            m = k == i; l1 = np.linalg.norm(Q[a][1] - Q[a][0]); l2 = l1 + np.linalg.norm(Q[a][2] - Q[a][1]); u2 = ss(l1 - .016, l1 + .016, t); u3 = ss(l2 - .014, l2 + .014, t); W[m, ix(nm(a, 1) + q)] += (fin * (1 - u2))[m]; W[m, ix(nm(a, 2) + q)] += (fin * u2 * (1 - u3))[m]; W[m, ix(nm(a, 3) + q)] += (fin * u2 * u3)[m]
    else:
        q = sd(1 if n.endswith('l') else -1); y = -V[:, 1]; toe = ss(j['toe'][2] - .05, j['toe'][2] + .03, V[:, 2]) * ss(.20, .14, V[:, 1]); hip = ss(-1.74, -1.83, y) * .6; chain((1 - toe) * (1 - hip), ['DEF-thigh' + q, 'DEF-shin' + q, 'DEF-foot' + q], [0, -j['shin'][1], -j['foot'][1] + .0], y, [0, .085, .045]); W[:, ix('DEF-toe' + q)] += toe.astype(np.float32); W[:, ix('DEF-hips')] += hip.astype(np.float32)
    return W / np.maximum(W.sum(1, keepdims=True), 1e-9)
def _segd(P, a, b): d = b - a; t = np.clip(((P - a) @ d) / (d @ d), 0, 1); return np.linalg.norm(P - a - t[:, None] * d, axis=1)
def INST(n, R): return [(skin_w, np.eye(3), np.zeros(3), 1.)]
# ---------------------------------------------------------------------------------------------------------------- cloth, cord, branches
NET = 'shushna_net'; RT = dict(sheet=(0., .70), rope=(.715, .795), bark=(.810, .890), reed=(.900, .952), clay=(.962, .998))
def tube(P, r, n=6, strip='bark', rep=1., u0=0., cap=True):
    """a round stick along P; u along it (metres times rep), v round it inside its strip of the sheet"""
    P = np.asarray(P, float); m = len(P); r = np.interp(T(0, 1, m), T(0, 1, len(np.atleast_1d(r))), np.atleast_1d(r)); D = unit_rows(np.gradient(P, axis=0)); u = unit(np.cross(D[0], [.31, .2, .93])); U = []
    for d in D: u = unit(u - d * (u @ d)); U.append(u)
    U = np.array(U); W = np.cross(D, U); a = T(0, 2 * pi, n + 1); N = (np.cos(a)[None, :, None] * U[:, None] + np.sin(a)[None, :, None] * W[:, None]); V = P[:, None] + N * r[:, None, None]; t = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]); v0, v1 = RT[strip]; UV = np.stack([np.repeat((u0 + t * rep)[:, None], n + 1, 1), np.tile(v0 + (v1 - v0) * a / (2 * pi), (m, 1))], -1)
    i = (np.arange(m - 1)[:, None] * (n + 1) + np.arange(n)[None]).reshape(-1); I = np.concatenate([np.stack([i, i + 1, i + n + 1], 1), np.stack([i + 1, i + n + 2, i + n + 1], 1)]); return [V.reshape(-1, 3), N.reshape(-1, 3), UV.reshape(-1, 2), I]
def grid(f, U, V, uv, W=None):
    """a sheet over U x V: f(u, v) -> points; uv(u, v)"""
    u, v = [a.reshape(-1) for a in np.meshgrid(U, V, indexing='ij')]; P = f(u, v); e = 1e-3; lo = lambda a, A: np.maximum(a - e, np.min(A) if np.min(A) >= 0 else -9); N = unit_rows(np.cross(f(u + e, v) - f(lo(u, U), v), f(u, v + e) - f(u, lo(v, V)))); m = len(V); i = (np.arange(len(U) - 1)[:, None] * m + np.arange(m - 1)[None]).reshape(-1); return [P, N, np.stack(uv(u, v), 1), np.concatenate([np.stack([i, i + m, i + 1], 1), np.stack([i + 1, i + m, i + m + 1], 1)])], u, v
def join(L): k = np.cumsum([0] + [len(q[0]) for q in L]); return [np.concatenate([q[i] for q in L]) for i in range(3)] + [np.concatenate([q[3] + o for q, o in zip(L, k)])]
def EXTRA(R):
    out = []; rg = np.random.default_rng(11); pos = R.pos; c, r = KILN
    def add(mat, g, bone=None, W=None, **k): I = np.asarray(g[3]).astype(np.int64); out.append(dict(mat=mat, part=k.pop('part', mat), V=g[0], N=g[1], UV=np.asarray(g[2], float), I=I, **(dict(W=W) if W is not None else dict(bone=bone)), **k))
    def stiff(W_, n): w = np.zeros((n, len(R.names)), np.float32); [w.__setitem__((slice(None), R.ix[k]), v) for k, v in W_.items()]; return w
    # --- heat: the lining of the kiln, its heart, the furnace behind the mask, embers in the twisted waist
    def egg(c, r, t, p, heat, sgn): 
        f = lambda u, v: c + np.stack([np.sin(u) * np.cos(v) * r[0], np.sin(v) * r[1], np.cos(u) * np.cos(v) * r[2]], -1); g, u, v = grid(f, t, p, lambda u, v: (u / (2 * pi) * 2 % 1.0001 * .0 + .5 + u / (2 * pi) * .96, heat(u, v))); n = g[1]; o = unit_rows((g[0] - c) / r ** 2) * sgn; k = np.cross(g[0][g[3][:, 1]] - g[0][g[3][:, 0]], g[0][g[3][:, 2]] - g[0][g[3][:, 0]]); fl = (k * o[g[3][:, 0]]).sum(1) < 0; g[3][fl] = g[3][fl][:, ::-1]; g[1] = o; return g
    add('kiln_hot', egg(c, r - .009, np.radians(T(72, 288, 23)), np.radians(T(-80, 72, 13)), lambda u, v: np.clip(.30 + .30 * (v + 1.4) / 2.6 + .22 * np.cos(u - pi) * 0 + .25 * (1 - np.cos(u - pi)), .02, .98), -1), 'DEF-spine.002'); add('kiln_hot', egg(A3(0, 2.375, -.035), A3(.078, .165, .066), T(0, 2 * pi, 17), T(-pi / 2, pi / 2, 11), lambda u, v: .03 + .20 * ss(.2, 1.4, v), 1), 'DEF-spine.002')
    add('kiln_hot', egg(MC + (0, -.005, -.018), A3(.084, .186, .118), np.radians(T(-85, 85, 13)), np.radians(T(-84, 74, 13)), lambda u, v: .16 + .30 * np.abs(u) + .12 * np.abs(v), 1), 'DEF-head'); g = tube(spline([(0, 1.80, -.060), (0, 1.95, -.05), (0, 2.13, -.05)], 8), (.050, .034, .075), 8); g[2] = np.stack([g[2][:, 0], .45 + .3 * ss(2.1, 1.8, g[0][:, 1])], 1); add('kiln_hot', g, 'DEF-spine.001')
    # --- crown: a dead thicket, tallest behind, leaning back with the wind; reeds stand between the branches
    L = []; RE = []
    def twig(p, d, L_, r0, lv, seed):
        b = np.random.default_rng(seed); q = [np.asarray(p, float)]; d = unit(d); n = 11 if lv == 0 else 7
        for i in range(n): d = unit(d + b.normal(0, .17 if lv == 0 else .22, 3) + A3(0, .035, -.05)); q.append(q[-1] + d * L_ / n)
        q = np.array(q); L.append(tube(q, (r0, r0 * .78, r0 * .55, r0 * .12), 6 if lv == 0 else 4, rep=1.2, u0=b.random()))
        if lv < 2:
            for k in range(4 if lv == 0 else 2): i = int(n * (.22 + .19 * k + .08 * b.random())) + (1 if lv else 0); i = min(i, n - 1); t = unit(q[i + 1] - q[i]); s = unit(np.cross(t, b.normal(0, 1, 3))); twig(q[i], t * .75 + s * .75 + A3(0, .15, 0), L_ * (.52 - .07 * k) * (.8 + .4 * b.random()), r0 * (.60 - .06 * k), lv + 1, seed * 7 + k + 1)
    for i, a in enumerate(np.radians(T(-160, 160, 9))):
        bk = .5 - .5 * math.cos(a); p = (math.sin(a) * .118, 3.325 - .01 * bk, math.cos(a) * .088 - .055); twig(p, (math.sin(a) * (.72 + .2 * rg.random()), .80 + .55 * bk, math.cos(a) * .42 - .18), .15 + .26 * bk + .07 * rg.random(), .0165 + .004 * rg.random(), 0, 100 + i)
    for s, a0, ln, sd in ((1, 1.05, .78, 401), (-1, .95, .98, 402), (1, 2.15, 1.12, 403), (-1, 2.3, .86, 404)):         # four great dead limbs, swept back like horns, no two alike
        b = np.random.default_rng(sd); q = [A3(s * math.sin(a0) * .112, 3.300, math.cos(a0) * .085 - .055)]; d = unit(A3(s * 1.0, .16, math.cos(a0) * .30 - .22))
        for i in range(15): k = i / 14; d = unit(d + A3(-s * .125 * k + b.normal(0, .06), .165 * (1 - .5 * k) + b.normal(0, .05), -.045 + b.normal(0, .06))); q.append(q[-1] + d * ln / 15)
        q = np.array(q); L.append(tube(q, (.031, .026, .020, .012, .002), 8, rep=1.0, u0=b.random()))
        for i, l2 in ((4, .36), (7, .30), (9, .24), (11, .18), (13, .12)): t = unit(q[i + 1] - q[i]); o = unit(np.cross(t, b.normal(0, 1, 3))); twig(q[i], t * .7 + o * .7 + A3(s * .1, .25, -.05), l2 * ln / .75, .0125 - .0006 * i, 1, sd * 13 + i)
    for i in range(26):
        a = pi + rg.normal(0, 1.15); bk = .5 - .5 * math.cos(a); p = A3(math.sin(a) * .100, 3.300, math.cos(a) * .075 - .055); d = unit(A3(math.sin(a) * .55 + rg.normal(0, .12), 1.0, math.cos(a) * .32 - .22 + rg.normal(0, .12))); ln = .20 + .30 * bk + .14 * rg.random(); b_ = A3(math.sin(a) * .5 + rg.normal(0, .25), -.35 - .5 * rg.random(), math.cos(a) * .3 - .45); w = unit(np.cross(d, A3(rg.normal(), .1, rg.normal()))) * (.0085 + .0045 * rg.random())
        f = lambda u, v, p=p, d=d, ln=ln, b_=b_, w=w: p + d * (u * ln)[:, None] + b_ * (ln * .42 * u ** 2.3)[:, None] + w * ((v - .5) * 2)[:, None]; g, _, _ = grid(f, T(0, 1, 8), T(0, 1, 2), lambda u, v: (.01 + .98 * u, RT['reed'][0] + .002 + (v) * (RT['reed'][1] - RT['reed'][0] - .004))); RE.append(g)
        if i % 5 == 0: q = p + d * (T(0, 1, 9)[:, None] * ln * 1.15) + b_ * (ln * .16 * T(0, 1, 9)[:, None] ** 2); L.append(tube(q, .0032, 4)); e, dd = q[-1], unit(q[-1] - q[-2]); g = tube(e + dd * np.array([-.10, -.095, -.085, -.02, -.01, 0])[:, None], (.003, .012, .0145, .0145, .011, .002), 7); g[2] = np.stack([.55 + .4 * (g[2][:, 0] % 1), RT['clay'][0] + .004 + .9 * (RT['clay'][1] - RT['clay'][0]) * (g[2][:, 1] - RT['bark'][0]) / (RT['bark'][1] - RT['bark'][0])], 1); L.append(g)
    g = join(L + RE); add(NET, g, 'DEF-head', part='crown')
    L, WW = [], []                                                                                  # water weed and root hair, dried where it hung: from the back of the skull over the shoulders
    for i in range(22):
        a = pi + rg.uniform(-1.55, 1.55); q = [A3(math.sin(a) * .118, 3.16 + .10 * rg.random(), math.cos(a) * .120 - .045)]; d = unit(A3(math.sin(a) * .30, -.8, math.cos(a) * .5)); ln = .42 + .52 * rg.random() * (.6 + .4 * abs(math.cos(a)))
        for k in range(12): d = unit(d + A3(rg.normal(0, .10), -.42, rg.normal(0, .10) - .02)); q.append(q[-1] + d * ln / 12)
        q = np.array(q); q[:, 2] = np.minimum(q[:, 2], -.150 - .15 * ss(3.02, 2.70, q[:, 1]) * (np.abs(q[:, 0]) < .30)) if i % 3 else q[:, 2]; L.append(tube(q, (.0085, .0075, .006, .0015), 4, 'rope' if i % 4 == 0 else 'bark', 1.3, rg.random())); y = L[-1][0][:, 1]; h = ss(2.92, 3.06, y); c_ = ss(2.72, 2.86, y) * (1 - h); w = np.zeros((len(y), len(R.names)), np.float32); w[:, R.ix['DEF-head']] = h; w[:, R.ix['DEF-neck']] = c_; w[:, R.ix['DEF-spine.003']] = 1 - h - c_; WW.append(w)
    add(NET, join(L), W=np.concatenate(WW), part='hair')
    # --- cloak: an inner sheet caked with mud, an outer net thrown over it, a shoulder fall, ropes, roots, clay weights
    sh = RT['sheet'][1]; suv = lambda f0=0., f1=1.: (lambda u, v: (f0 + (f1 - f0) * v, (.02 + .96 * (u + 1) / 2) * sh)); ex = lambda u, v: np.stack([1 + 0 * u], 1)
    for ly, nu, nv, v1, a, b in ((0, 45, 30, 1., 0., 1.), (1, 37, 23, .80, 1., .02)): g, u, v = grid(lambda u, v, ly=ly: cloak(u, v, ly), T(-1, 1, nu) * (1 if ly == 0 else .97), T(0, v1, nv), suv(a, b)); add(NET, g, W=cloak_w(u, v, R), part='cloak')
    L, WW = [], []
    for k, u0 in enumerate((.985, .78, .42, .08, -.25, -.58, -.985)):
        vv = T(0, .93 - .05 * (k % 2), 26); uu = u0 + .035 * np.sin(vv * 9 + k); P = cloak(uu, vv, 1) + [0, 0, -.014]; g = tube(P, .0085 if k % 2 else .0115, 5, 'rope', 1.); L.append(g); WW.append(cloak_w(np.repeat(uu, 6), np.repeat(vv, 6), R))
    for k in range(9):                                                                              # roots that came up with the net
        u0 = rg.uniform(-.9, .9); va, vb = rg.uniform(0, .25), rg.uniform(.6, 1.); vv = T(va, vb, 18); uu = np.clip(u0 + np.cumsum(rg.normal(0, .022, 18)), -.99, .99); P = cloak(uu, vv, 1) + np.cumsum(rg.normal(0, .005, (18, 3)), 0) + [0, 0, -.016]; L.append(tube(P, (.013, .010, .006, .002), 5, 'bark', 1.1)); WW.append(cloak_w(np.repeat(uu, 6), np.repeat(vv, 6), R))
    hem = T(-.97, .97, 46); vv = .865 + .035 * np.sin(hem * 9) + .02 * np.sin(hem * 23); P = cloak(hem, vv, 0) + [0, 0, -.012]; L.append(tube(P, .0095, 5, 'rope', 1.)); WW.append(cloak_w(np.repeat(hem, 6), np.repeat(vv, 6), R))
    for i in range(1, 45, 2):                                                                       # terracotta net sinkers on short cords
        p = P[i] + rg.normal(0, .006, 3); d = .035 + .06 * rg.random(); L.append(tube([p, p - (0, d, 0)], .0028, 4, 'rope')); q = tube(p - (0, d, 0) + np.array([.004, .0, -.008, -.024, -.040, -.050, -.052])[:, None] * A3(0, 1, 0), np.array([.006, .012, .018, .0215, .019, .012, .004]) * rg.uniform(.8, 1.15), 8); q[2] = np.stack([.02 + .46 * (q[2][:, 0] * 8 % 1), RT['clay'][0] + .003 + .9 * (RT['clay'][1] - RT['clay'][0]) * (q[2][:, 1] - RT['bark'][0]) / (RT['bark'][1] - RT['bark'][0])], 1); L.append(q); w = cloak_w(np.array([hem[i]]), np.array([vv[i]]), R); WW += [np.repeat(w, len(L[-2][0]), 0), np.repeat(w, len(q[0]), 0)]
    add(NET, join(L), W=np.concatenate(WW), part='cords')
    def fall(u, v):                                                                                 # a second net, bunched round his neck like a shawl and slipping off one shoulder: u round the neck, 0 = front
        a = u * pi; s, c_ = np.sin(a), np.cos(a); lean = .5 + .5 * np.sin(a - .35); R0 = .088 + (.165 + .150 * np.abs(s) ** .8 + .05 * lean) * v ** .8; fo = np.sin(a * 9 + 2.2 * np.sin(a * 2) + v * 2.4) * .60 + np.sin(a * 17 + v * 4 + 1) * .30; am = .030 * ss(0, .5, v) + .006; rx = R0 * (1 + .12 * v) + am * fo * (.4 + .6 * np.abs(c_)); rz = R0 * (.84 - .15 * np.abs(s)) + am * fo
        roll = .020 * np.sin(v * 15 + np.sin(a * 3) * 1.1) * (1 - v) * ss(0, .12, v); return np.stack([s * rx, 2.905 - .045 * v + roll - (.115 + .135 * lean) * v ** 2.1 * (1 - .45 * np.abs(s) ** 2) + .020 * fo * v, c_ * rz - .055 - .050 * (1 - c_) * v], -1)
    g, u, v = grid(fall, T(-1, 1, 73), T(0, 1, 11), lambda u, v: (.40 + .55 * v + .06 * np.sin(u * 3), (.5 + .47 * u) * sh)); P = g[0]; a = ss(.16, .34, np.abs(P[:, 0])); W = np.zeros((len(P), len(R.names)), np.float32); nk = ss(.35, .0, v) * (1 - a); W[:, R.ix['DEF-neck']] = nk; W[:, R.ix['DEF-spine.003']] = (1 - a) * (1 - nk)
    for q, sd in ((1, '.L'), (-1, '.R')): m = np.sign(P[:, 0]) == q; W[m, R.ix['DEF-shoulder' + sd]] = a[m]
    W /= W.sum(1, keepdims=True); add(NET, g, W=W, part='fall')
    # --- what hangs from the hips: a rope, and long torn strips before, behind and beside
    pn = f'{TMP}/out/shushna_{NET}_col.png'; taken = []
    def best(ln, w):                                                                                # cut each strip from a part of the sheet that is still cloth
        if not os.path.exists(pn): return rg.uniform(.02, .78)
        from PIL import Image; AL = best.__dict__.setdefault('a', np.asarray(Image.open(pn))[::8, ::8, 3] > 107); q = np.linspace(.03, .97 - w * 2 / 1.45, 60); n = AL.shape[0]; c = [AL[int(x * sh * n):int((x + w * 2 / 1.45) * sh * n) + 1, int((1 - ln * .46) * n):int(.95 * n)].mean() - sum(.25 * (abs(x - t) < .08) for t in taken) for x in q]; taken.append(q[int(np.argmax(c))]); return taken[-1]
    L, WW = [], []; a = T(0, 2 * pi, 48); sq = lambda a: (np.sign(np.sin(a)) * np.abs(np.sin(a)) ** .72 * .292, np.sign(np.cos(a)) * np.abs(np.cos(a)) ** .72 * .205 - .055)          # the girdle is squarish: it goes round two thighs
    for y, rr, k in ((1.800, .030, 0), (1.775, .034, 1)): P = np.stack([sq(a)[0] * (1 + .5 * (rr - .03)), y + .016 * np.cos(a * 2 + k) - .030 * np.cos(a), sq(a)[1] * (1 + .5 * (rr - .03))], 1); L.append(tube(P, .0125, 6, 'rope', 1.)); WW.append(stiff({'DEF-hips': 1.}, len(L[-1][0])))
    for i, (ang, ln, w) in enumerate(((-.05, 1.02, .085), (.42, .56, .052), (-.50, .84, .062), (.90, .78, .070), (-1.00, .46, .060), (1.40, .92, .080), (-1.52, .98, .070), (2.0, .62, .07), (-2.05, .76, .08), (2.65, .90, .09), (-2.7, .70, .08))):
        d = A3(math.sin(ang), 0, math.cos(ang)); t = A3(d[2], 0, -d[0]); o = A3(sq(ang)[0], 1.805 - .030 * d[2], sq(ang)[1]); ph = rg.uniform(0, 6); f = lambda u, v, o=o, d=d, t=t, ln=ln, w=w, ph=ph: o + t * ((v - .5) * 2 * w * (1 - .25 * u))[:, None] + d * (.012 + .055 * u ** .7 + .020 * np.sin(u * 7 + ph) * u + .012 * np.sin(v * 9 + ph + u * 3) * (.3 + u))[:, None] + np.stack([0 * u, -ln * u, 0 * u], 1); v0 = best(ln, w); g, u, v = grid(f, T(0, 1, 13), T(0, 1, 4), lambda u, v, v0=v0, ln=ln, w=w: (1.0 - ln * .46 * (1 - u), (v0 + v * w * 2 / 1.45) * sh)); side = '.L' if ang > 0 else '.R'; th = ss(.05, .6, u) * (.72 if abs(math.sin(ang)) > .35 else .36)
        W = np.zeros((len(u), len(R.names)), np.float32); W[:, R.ix['DEF-hips']] = 1 - th
        if abs(ang) < .2 or abs(ang) > 2.7: W[:, R.ix['DEF-thigh.L']] = th / 2; W[:, R.ix['DEF-thigh.R']] = th / 2
        else: W[:, R.ix['DEF-thigh' + side]] = th
        L.append(g); WW.append(W)
    add(NET, join(L), W=np.concatenate(WW), part='hips'); return out
MATERIAL = 'shushna_ember_clay'; HEIGHT = 3.4; TILED = (NET,); MATX = {NET: dict(alphaMode='MASK', alphaCutoff=.42, doubleSided=True)}; EMIT = ((1., .34, .07), 1.1)
GLOW = {'kiln_hot': ((1., .50, .17), 2.2, (.05, .02, .01))}; GLOWTEX = {'kiln_hot': 'kiln'}
def save(path, A): from PIL import Image; Image.fromarray((np.clip(A, 0, 1) * 255 + .5).astype(np.uint8)).save(path, compress_level=1)
srgb = lambda c: np.where(c < .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-6) ** (1 / 2.4) - .055)
def kiln_texture(path, size=512):
    y, x = np.mgrid[:size, :size].astype(np.float32) / size; a = x * 2 * pi; P = np.stack([np.cos(a) * .9, np.sin(a) * .9, y * 2.2], -1).reshape(-1, 3).astype(F); n = fbm_arr(P, 3., 5, 5).reshape(size, size); c = cells(P, 3.2, 3, .5)[:, 0].reshape(size, size); t = np.clip(1.04 - y * 1.05 + .40 * n - .45 * np.exp(-(c / .10) ** 2) * ss(.1, .5, y) * .0 - .35 * ss(.10, .0, c) * ss(.12, .5, y), 0, 1); im = np.stack([np.clip(t * 1.6, 0, 1), np.clip(t ** 1.25 * 1.12, 0, 1), np.clip(t ** 1.7 * 1.15, 0, 1)], -1); save(path, srgb(im))
def net_texture(path, size=2048):
    """one sheet of old fishing net and sackcloth (2.15 m along u, 1.5 m over v 0-.7), a rope, a root, a reed leaf, fired clay. Writes _col (with alpha), _nrm, _orm beside path."""
    S_ = size; y, x = np.mgrid[:S_, :S_].astype(np.float32); u, v = (x + .5) / S_, (y + .5) / S_; H = np.zeros((S_, S_), F); C = np.zeros((S_, S_, 3), F); al = np.zeros((S_, S_), F); rough = np.full((S_, S_), .9, F); A = lambda *c: np.array(c, F); nz = lambda fx, fy, o, s: fbm_arr(np.stack([u * fx, v * fy, 0 * u], -1).reshape(-1, 3).astype(F), 1., o, s).reshape(S_, S_); wob = lambda f, s: nz(f, f, 4, s)
    n1, n2, n3 = wob(5, 1), wob(22, 2), wob(120, 3); X, Y = u * 2.15, v / .70 * 1.5; X = X + .030 * wob(4, 5) + .010 * n2 * .6; Y = Y + .030 * wob(4, 6) + .008 * wob(20, 7)
    cs = .036; a, b = (X + Y * 1.25) / cs, (X - Y * 1.25) / cs; da, db = np.abs(a - np.round(a)) * cs / 1.6, np.abs(b - np.round(b)) * cs / 1.6; w = .00235; cord = np.maximum(ss(w, w * .55, da), ss(w, w * .55, db)); hc = np.maximum(np.sqrt(np.clip(1 - (da / w) ** 2, 0, 1)), np.sqrt(np.clip(1 - (db / w) ** 2, 0, 1))) * .0024; kn = np.hypot(da, db); knot = ss(.0052, .0035, kn); hc = np.maximum(hc, np.sqrt(np.clip(1 - (kn / .0052) ** 2, 0, 1)) * .0042); cord = np.maximum(cord, knot); tw = .5 + .5 * np.sin((a if True else b) * 46 + b * 46)
    lo = np.clip(u, 0, 1); cloth = ss(.02, .10, n1 * .9 + .55 * wob(13, 9) + .50 * (.55 - lo) + .12); wv = .5 + .25 * np.sin(u * S_ * 2 * pi / 9.) + .25 * np.sin(v * S_ * 2 * pi / 9. + pi * np.floor(u * S_ / 4.5)); fray = ss(.0, .5, cloth - (.5 + .6 * n3)); weave = cloth * np.where(cloth > .97, 1, fray); hw = .0010 * wv + .0022 * cloth + .004 * np.maximum(0, n2); mud = ss(.10, .32, wob(7, 12) + .25 * (.30 - lo))
    alpha = np.maximum(cord, weave); hole = ss(.235, .285, wob(6, 21) * .9 + .10 * lo); alpha = np.where(hole > .5, 0, alpha); edge = .90 + .26 * wob(15, 22) + .10 * wob(60, 24) + .05 * np.sin(v * 41) - u; ed = np.minimum(edge, np.minimum(v, .70 - v) * 1.1 - .004 * (u > .12) + .075 * wob(11, 23) * ss(.05, .3, u) + .02 * wob(50, 25) + .012 * ss(.3, .05, u)); ed = np.minimum(ed, np.minimum(v, .70 - v) + .8 * u - .055 + .02 * wob(30, 26)); alpha = np.where(ed < 0, 0, alpha); s_ = v < .705
    col = np.where(weave[..., None] > cord[..., None], A(.150, .112, .078) * (1 + .7 * n1[..., None]) * (.75 + .5 * wv[..., None]), A(.255, .205, .150) * (.72 + .5 * tw[..., None])); col = col * (1 - .75 * mud[..., None]) + A(.300, .222, .155) * (.85 + .5 * n2[..., None]) * .75 * mud[..., None]; salt = ss(.16, .34, wob(9, 31) + .12 * n3 + .10 * (lo - .5)); col = col * (1 - .6 * salt[..., None]) + A(.56, .53, .48) * .6 * salt[..., None]; C = np.where(s_[..., None], col, C); H = np.where(s_, np.maximum(hc * (cord > 0), hw * (weave > 0)) + .0016 * mud * (1 + n3) + .0006 * n3, H); al = np.where(s_, alpha, al)
    def strip(k): a, b = RT[k]; return (v >= a - .006) & (v < b + .006), np.clip((v - a) / (b - a), 0, 1)
    m, t = strip('rope'); f = (u * 26 + t * 3) % 1; h = np.sqrt(np.clip(1 - ((f - .5) * 2) ** 2, 0, 1)); fib = np.sin((u * 26 * 7 + t * 60) * 2 * pi) * .5 + .5; C = np.where(m[..., None], A(.285, .225, .155) * (.45 + .6 * h[..., None] + .15 * fib[..., None]) * (1 + .6 * n2[..., None]), C); H = np.where(m, h * .0045 + fib * .0006, H); al = np.where(m, 1, al)
    per = lambda fx, fy, o, s: fbm_arr(np.stack([np.cos(u * 2 * pi) * fx, np.sin(u * 2 * pi) * fx, v * fy], -1).reshape(-1, 3).astype(F), 1., o, s).reshape(S_, S_)
    m, t = strip('bark'); g1, g2 = per(1.6, 150, 5, 41), per(7, 300, 4, 42); C = np.where(m[..., None], np.clip(A(.205, .168, .130) * (1 + 1.1 * g1[..., None] + .6 * g2[..., None]), .02, 1) * (1 - .55 * ss(.10, .30, g2)[..., None] * .8) + .16 * ss(.05, .25, g1)[..., None] * A(1, .95, .86), C); H = np.where(m, .0050 * g1 + .0035 * g2, H); al = np.where(m, 1, al)
    m, t = strip('reed'); q = np.abs(t - .5) * 2; prof = np.minimum(1, 3.0 * u + .55) * np.clip(1 - u, 0, 1) ** .42; C = np.where(m[..., None], A(.44, .345, .205) * (.72 + .35 * np.sin(t * 60)[..., None] * .3 + .5 * per(.8, 320, 3, 51)[..., None] + .25) * (1 - .45 * ss(.55, 1., u)[..., None]), C); H = np.where(m, .0010 * np.sin(t * 60) + .003 * np.exp(-(q / .12) ** 2), H); al = np.where(m, (q < prof).astype(F), al); rough = np.where(m, .68, rough)
    m, t = strip('clay'); C = np.where(m[..., None], np.where((u < .5)[..., None], A(.40, .185, .105), A(.135, .078, .046)) * (1 + .8 * n2[..., None] + .5 * n3[..., None]), C); H = np.where(m, .0010 * n3 + .0012 * n2, H); al = np.where(m, 1, al); al = np.where((v > .956) & (v < .962), 1, al)
    ppm = S_ / 2.15; gy, gx = np.gradient(H); k = ppm * 1.0; N = np.stack([-gx * k, gy * k, np.ones_like(H)], -1); N /= np.linalg.norm(N, axis=-1, keepdims=True); from scipy.ndimage import gaussian_filter, distance_transform_edt; ao = np.clip(1 - (gaussian_filter(H, 7) - H) * 260, .35, 1); al = gaussian_filter(al, .55); al = np.clip((al - .5) * 1.35 + .5 + .06 * (al > .25), 0, 1); i = distance_transform_edt(al < .35, return_distances=False, return_indices=True); C = C[i[0], i[1]]; base = path[:-4] if path.endswith('.png') else path
    save(base + '_col.png', np.dstack([srgb(np.clip(C, .01, .95)), al])); save(base + '_nrm.png', N * .5 + .5); save(base + '_orm.png', np.dstack([ao, rough, 0 * ao]))
TEXTURES = {'kiln': kiln_texture, NET: net_texture}
PARTS = {'trunk': (trunk, .0050, 15000, 1., None, 0), 'head': (head, .0030, 9000, 1.7, 'DEF-head', 0), 'jaw': (jaw, .0028, 1800, 1.7, 'jaw', 0), 'ribs_l': (ribs_l, .0038, 5000, 1.15, 'ribs_L', 0), 'ribs_r': (ribs_r, .0038, 5000, 1.15, 'ribs_R', 0), 'arm_l': (arm_l, .0044, 9500, 1., None, 0), 'arm_r': (arm_r, .0044, 9500, 1., None, 0), 'leg_l': (leg_l, .0048, 6500, .95, None, 0), 'leg_r': (leg_r, .0048, 6500, .95, None, 0)}
if __name__ == '__main__':
    import time; n, out = sys.argv[1:3]; kw = dict(a.split('=', 1) for a in sys.argv[3:]); fn, h0 = PARTS[n][:2]; h = float(kw.pop('h', h0 * 1.5)); t = time.time(); v = fn(h); print(n, v.n, round(time.time() - t, 1), 's'); views = [tuple(float(x) for x in w.split(':')) for w in kw.pop('views', '0:4,38:8,90:4,180:6').split(',')]; k2 = {}
    if 'zoom' in kw: k2['zoom'] = float(kw['zoom'])
    if 'center' in kw: k2['center'] = [float(x) for x in kw['center'].split(',')]
    sheet(v, out, views, size=tuple(int(x) for x in kw.get('size', '480x640').split('x')), **k2)
