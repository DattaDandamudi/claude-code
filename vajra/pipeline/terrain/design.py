"""The designed shape of the land, before any erosion: valley, river, foothills, amphitheatre, the three horns, far ranges."""
import ctypes, os
import numpy as np
from layout_py import ZONES, PATHS, PEAKS, corridor, polyline, smooth
_lib = ctypes.CDLL(os.environ.get('VAJRA_ERODE', os.path.join(os.path.dirname(__file__), 'liberode.so')))
fp = np.ctypeslib.ndpointer(np.float32, flags='C_CONTIGUOUS'); F, I, U = ctypes.c_float, ctypes.c_int, ctypes.c_uint32
_lib.fbm.argtypes = [fp, fp, fp, ctypes.c_long, I, F, F, U]; _lib.ridged.argtypes = [fp, fp, fp, ctypes.c_long, I, F, F, F, U]
f32 = lambda a: np.ascontiguousarray(a, np.float32)
def fbm(X, Z, wl, octv=5, gain=0.5, seed=1, lac=2.03):
    o = np.empty(X.shape, np.float32); _lib.fbm(f32(X / wl), f32(Z / wl), o, o.size, octv, lac, gain, seed); return o
def ridged(X, Z, wl, octv=6, gain=0.52, sharp=1.6, seed=1, lac=2.03):
    o = np.empty(X.shape, np.float32); _lib.ridged(f32(X / wl), f32(Z / wl), o, o.size, octv, lac, gain, sharp, seed); return o
def ss(a, b, v): return smooth((v - a) / (b - a))
def lerp(a, b, t): return a + (b - a) * t

# The Sarasvati, upstream to downstream: [x, bed y, z, half width]. Rises in the summit moat, leaves through the eastern gap,
# bends south past the temple, crosses the player's route between ashram and stepwell, and runs out to the west-south-west where the sun sets.
RIVER = [[52, 37.0, -612, 9], [92, 34.5, -583, 12], [140, 31, -552, 14], [192, 25, -508, 16], [222, 18, -448, 20], [226, 11.5, -382, 25], [208, 6.5, -312, 30], [172, 2.6, -244, 34], [130, -0.4, -182, 38], [74, -2.7, -128, 40],
         [0, -3.7, -96, 40], [-78, -4.8, -82, 44], [-168, -6.4, -52, 52], [-284, -8.5, -2, 60], [-424, -11, 52, 70], [-560, -13.5, 98, 82], [-660, -15, 128, 92], [-950, -19, 224, 120], [-1600, -27, 380, 170], [-2700, -38, 520, 240], [-4400, -52, 700, 300]]
# A tributary from the east. Also the window through which the first sun reaches the summit ring.
TRIB = [[4400, 96, -420, 260], [2600, 74, -520, 170], [1500, 58, -590, 90], [900, 46.5, -596, 50], [640, 40, -588, 32], [430, 34, -566, 22], [290, 27.5, -524, 14], [200, 24, -496, 12]]

def catmull(P, k=14):
    P = np.asarray(P, float); Q = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]]); out = []
    for i in range(1, len(Q) - 2):
        a, b, c, d = Q[i - 1:i + 3]
        for t in np.arange(k) / k: out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.vstack(out + [P[-1]])
RIVER_S, TRIB_S = catmull(RIVER, 10), catmull(TRIB, 6)

HORNS = [ # tip from layout; arete azimuths (atan2(dz,dx)), base offset (leans the horn), base height
    dict(ar=[(1.35, .55), (2.75, .5), (-2.2, .6), (-.35, .5)], lean=(-46, 16), base=52, tw=.36, seed=11),
    dict(ar=[(1.62, .5), (3.02, .55), (-1.5, .6), (.12, .5)], lean=(20, -34), base=60, tw=.44, seed=23),
    dict(ar=[(1.9, .5), (.42, .55), (-.95, .6), (-2.75, .5)], lean=(52, 6), base=48, tw=.36, seed=37)]
def horn(X, Z, k):
    p, q = PEAKS[k], HORNS[k]; H, r = p['h'], p['r']
    wx = 13 * fbm(X, Z, 70, 4, .5, q['seed']); wz = 13 * fbm(X, Z, 70, 4, .5, q['seed'] + 5); h = np.zeros(X.shape)
    for _ in range(7): # the axis moves with height, so solve the lean by iteration
        far = (1 - np.clip(h, 0, 1)); s = far ** 1.4; near = ss(0, 40, np.hypot(X - p['x'], Z - p['z']))
        cx, cz = p['x'] + q['lean'][0] * s, p['z'] + q['lean'][1] * s; dx, dz = X - cx + wx * near, Z - cz + wz * near; d = np.hypot(dx, dz); th = np.arctan2(dz, dx)
        R = np.full(X.shape, .72)
        for a, w in q['ar']: v = np.abs((th - a + .35 * (d / r) + np.pi) % (2 * np.pi) - np.pi); R = np.maximum(R, .72 + .5 * np.clip(1 - v / (w * 1.5), 0, 1) ** 1.25)
        t = d / (r * R); g = .70 * np.clip(1 - t, 0, 1) ** 1.45 + .30 * np.clip(1 - t / q['tw'], 0, 1) ** 1.15; h = .5 * h + .5 * g
    return g, H, q['base']

def idw(X, Z, P, soft=30.0):
    """Smooth bed height field: no seams where the nearest point of the river jumps."""
    a = np.zeros(X.shape); b = np.zeros(X.shape)
    for p in P[::2]: w = 1 / ((X - p[0]) ** 2 + (Z - p[2]) ** 2 + soft * soft) ** 2; a += w * p[1]; b += w
    return a / b

def smax(a, b, k): h = np.clip(.5 + .5 * (a - b) / k, 0, 1); return b + (a - b) * h + k * h * (1 - h)

def fields(X, Z):
    """Signed distances every stage needs."""
    w, y, dist, hole = corridor(X, Z)
    rd, rs, rv = polyline(X, Z, RIVER_S.tolist()); td, ts, tv = polyline(X, Z, TRIB_S.tolist())
    return dict(w=w, y=y, dist=dist, hole=hole, rd=rd, rs=rs, bed=rv[..., 0], rhalf=rv[..., 1], rx=rv[..., 2], td=td, ts=ts, tbed=tv[..., 0], tx=tv[..., 2], thalf=tv[..., 1])

def macro(X, Z, f):
    S = ZONES['summit']; T = ZONES['temple']; rS = np.hypot(X - S['x'], Z - S['z'])
    wx = X + 60 * fbm(X, Z, 420, 4, .5, 71); wz = Z + 60 * fbm(X, Z, 420, 4, .5, 72)
    # valley floor: banks a few metres above the bed, rising slowly away from the water
    rr = np.maximum(f['rd'], 0); tt = np.maximum(f['td'], 0) + 900 * ss(330, 60, X) ** 2
    floor = idw(X, Z, RIVER_S) + 4.2 + np.minimum(rr * .028, 30) + 1.6 * fbm(X, Z, 90, 5, .5, 3)
    wR, wT = tt ** 4 + 1e-3, rr ** 4 + 1e-3; floorT = idw(X, Z, TRIB_S) + 4 + np.minimum(tt * .05, 34); floor = (floor * wR + floorT * wT) / (wR + wT)
    # temple plateau, with an escarpment on the river side
    ex = 30 * fbm(X, Z, 120, 4, .5, 8); px = np.maximum(-(X + 105) + ex, X - 72 + .5 * ex); pz = np.maximum(Z + 262 + .5 * ex, -(Z + 400)); pd = np.maximum(px, pz); plat = 11.4 + 1.5 * fbm(X, Z, 60, 4, .5, 9)
    floor = lerp(floor, np.maximum(plat, floor), 1 - ss(-6, 26, pd)); floor = lerp(floor, plat + 4, (1 - ss(-6, 40, pd)) * ss(10, 34, floor))
    # foothills: grow with distance from river and route, taller to the north
    dC = np.minimum(np.minimum(rr, tt), np.maximum(f['dist'], 0) * .9)
    north = ss(200, -700, Z); amp = lerp(62, 150, north) + 40 * ss(-900, -2400, Z); rg = ridged(wx, wz, 430, 7, .5, 1.5, 101); hills = amp * (.18 + 1.05 * rg ** 1.15) * ss(18, 250, dC + 26 * fbm(X, Z, 80, 4, .5, 14)); hills *= lerp(.45, 1, ss(330, -60, Z))
    # the far snows, a broad anisotropic range standing across the north
    snow = ridged(wx * .8 + 300, wz * 1.25, 1500, 8, .47, 1.9, 131); hills += (90 + 520 * snow) * ss(-1250, -2900, Z + 260 * fbm(X, Z, 900, 3, .5, 133)) + 150 * ss(900, 2600, np.abs(X)) * ss(-250, -1400, Z) * snow
    # the hermitage stands in open plain, not in a bowl: level ground well past the pad, with a ragged edge
    A = ZONES['ashram']; ra = np.hypot(X - A['x'], Z - A['z']) + 30 * fbm(X, Z, 95, 4, .5, 61); h = floor + hills; h = lerp(h, .25 + .9 * fbm(X, Z, 48, 4, .5, 62) + (ra - 46) * .012, 1 - ss(74, 150, ra))
    # spur that carries the stair of wind: ground falls away on both sides of the path
    sd, _, sv = polyline(X, Z, PATHS['windstair']); sy = idw(X, Z, catmull(PATHS['windstair'], 12), 5.0); up = np.clip((sy - 12) / 48, 0, 1); drop = np.maximum(sd, 0)
    spur = sy - .6 - drop * (.28 + .75 * up) - 12 * up * ss(6, 26, drop) + 9 * up * fbm(X, Z, 34, 4, .55, 41); wsp = 1 - ss(16, 78, drop); h = lerp(h, np.maximum(spur, np.minimum(h, 36)), wsp * ss(-372, -392, Z) * ss(26, 44, rS))
    # amphitheatre and moat round the ring
    moat = 37.5 + 5 * fbm(X, Z, 46, 4, .5, 51) + 26 * ss(74, 150, rS); south = ss(-590, -470, Z); amph = 1 - ss(60, 132, rS + 18 * fbm(X, Z, 60, 3, .5, 53)); amph *= 1 - .92 * south
    h = lerp(h, np.where(rS < 90, moat, np.minimum(np.maximum(h, moat), moat + 20)), amph)
    # the massif: ridges join the horns
    ridge = -1e3 * np.ones(X.shape); PK = [(-150, -690, 150), (-78, -772, 128), (5, -780, 176), (92, -766, 122), (165, -700, 142)]
    for a, b in zip(PK[:-1], PK[1:]):
        dx, dz = b[0] - a[0], b[1] - a[1]; t = np.clip(((X - a[0]) * dx + (Z - a[1]) * dz) / (dx * dx + dz * dz), 0, 1); d = np.hypot(X - a[0] - dx * t, Z - a[1] - dz * t); ridge = np.maximum(ridge, a[2] + (b[2] - a[2]) * t - d * .92 + 10 * fbm(X, Z, 40, 4, .5, 61))
    h = smax(h, ridge, 16)
    for k in range(3):
        g, H, base = horn(X, Z, k); hh = base + (H - base) * g; h = lerp(h, smax(h, hh, 10), ss(0, .07, g))
    # sunrise window: nothing in the east above the first sun
    dist = np.hypot(X, Z + 560); az = np.abs(np.arctan2(Z + 560, X)); lim = 50 + dist * .0085; win = (1 - ss(.10, .30, az)) * ss(90, 200, X); h = lerp(h, np.minimum(h, lim - 6 + 6 * fbm(X, Z, 300, 4, .5, 91)), win)
    # river bed cut last
    return h

def carve_river(h, X, Z, f, strength=1.0):
    """Bed, braids, bars and cut banks. Returns height and a 0..1 bed mask."""
    wob = 7 * fbm(X, Z, 46, 4, .5, 201); out = np.zeros(X.shape)
    for d, s, cx, bed, half, seed in ((f['td'], f['ts'], f['tx'], f['tbed'], f['thalf'], 31), (f['rd'], f['rs'], f['rx'], f['bed'], f['rhalf'], 7)):
        k = np.clip(half / 40, .3, 2.2); d = d + wob * k
        c = cx + 9 * k * fbm(s, cx * .3, 110, 3, .5, seed + 1); a = s + 14 * fbm(X, Z, 38, 3, .5, seed + 2)
        br = ridged(a * .42 + 9 * fbm(X, Z, 30, 2, .5, seed + 8), c + 10 * k * fbm(X, Z, 52, 3, .5, seed + 9), 30 * k, 3, .45, 1.3, seed + 3); br2 = ridged(a * .55, c + 4 * fbm(X, Z, 17, 2, .5, seed + 7), 13, 3, .45, 1.2, seed + 4)
        depth = 1.9 * (br - .52) + .55 * (br2 - .5); bedh = bed + (.55 - 1.5 * depth) * np.clip(k, .5, 1.25) + .12 * fbm(X, Z, 4, 3, .5, seed + 6)
        bank = ss(-1.5, 9 + 5 * np.clip(k, .4, 1.6), d); m = (1 - bank) * strength; h = np.where(m > 0, lerp(h, np.minimum(bedh, h + 2.0), m), h); out = np.maximum(out, 1 - ss(-5, 3, d))
    return h, out
