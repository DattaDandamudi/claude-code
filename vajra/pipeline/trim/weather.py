"""Six centuries in the open: softened crests, chipped arrises, lost pieces, cracks, pits, chisel marks, lichen and soot. Works in pixels at 4096 (10.24 px per cm)."""
from carve import *
import scipy.fft as sf, scipy.ndimage as ni
N_ = 4096
def noise(seed, lo, hi, beta=1., aniso=(1, 1), n=N_):
    """Periodic band-limited noise, unit deviation. lo, hi: wavelengths in px."""
    r = np.random.default_rng(seed); w = sf.rfft2(r.standard_normal((n, n), F), workers=3); fy = sf.fftfreq(n)[:, None].astype(F) * aniso[1]; fx = sf.rfftfreq(n)[None, :].astype(F) * aniso[0]; f = np.sqrt(fx * fx + fy * fy) + 1e-9; w *= f ** -beta * np.exp(-(f * lo) ** 2 * 1.2) * (1 - np.exp(-(f * hi) ** 2 * 1.2)); a = sf.irfft2(w, s=(n, n), workers=3).astype(F); return a / a.std()
def G(H, s): return ni.gaussian_filter(H, s, mode=('nearest', 'wrap'), truncate=3.)
def bandG(H, s, bands):
    """Gaussian that never mixes neighbouring rows of the sheet."""
    out = np.empty_like(H)
    for a, b in bands: out[a:b] = ni.gaussian_filter(H[a:b], s, mode=('nearest', 'wrap'), truncate=3.)
    return out
BANDS = [(0, 512), (512, 1024), (1024, 1536), (1536, 2048), (2048, 2176), (2176, 2304), (2304, 2432), (2432, 2560), (2560, 3072), (3072, 4096)]
def bandmap():
    b = np.zeros(N_, np.int32)
    for i, (a, c) in enumerate(BANDS): b[a:c] = i
    return b
def crack(rng, x, y, ang, L_, band):
    P = [(x, y)]; a = ang
    while len(P) * 5 < L_: a += rng.normal(0, .28) + (ang - a) * .12; x += np.cos(a) * 5; y += np.sin(a) * 5; P.append((x, y))
    return np.array([p for p in P if band[0] + 6 < p[1] < band[1] - 6])
def weather(H, seed=1):
    rng = np.random.default_rng(seed); band = bandmap(); H = H.astype(F).copy(); H0 = H.copy(); info = {}
    n_low = noise(1, 60, 700, 1.4); n_mid = noise(2, 10, 90, 1.1); n_fine = noise(3, 2.2, 12, .6)
    # abrasion: what stands proud of its surroundings is worn first
    for s, k in ((1.6, .34), (6., .20), (16., .07)): B = bandG(H, s, BANDS); c = np.clip(H - B, 0, None); H -= c * k * np.clip(.62 + .55 * n_low, .08, 1.7)
    w = np.clip(.35 + .25 * n_low, .1, .8); H = ((1 - w) * H + w * bandG(H, .8, BANDS)).astype(F)
    # chips along arrises
    E = np.clip(H - bandG(H, 5., BANDS), 0, None); p = (E * np.clip(n_low + .5, 0.03, 3) * (E > 1.2)).ravel(); p = np.cumsum(p, dtype=np.float64); idx = np.searchsorted(p, rng.random(5200) * p[-1]); ys, xs = np.divmod(idx, N_); r = 2.2 + rng.pareto(2.3, len(idx)) * 2.4; r = np.clip(r, 2.2, 19)
    for x, y, R in FACES: near = np.hypot((xs - x * 10.24 + N_ / 2) % N_ - N_ / 2, ys - y * 10.24) < R * 10.24; r[near] = np.minimum(r[near], 3.2)  # big random chips stay off eyes and beaks
    z = H[ys, xs]; tilt = rng.normal(0, .3, (len(idx), 2)); Q = np.stack([xs, ys, r, z - r * rng.uniform(.12, .38, len(idx)), tilt[:, 0], tilt[:, 1], r * .4, r * .03], 1).astype(F); Q = np.ascontiguousarray(Q); H = np.ascontiguousarray(H); nm = np.ascontiguousarray(n_mid * .55 + n_fine * .12, F); L.chips(_p_(H), _p_(nm), _p_(band), N_, N_, _p_(Q), len(Q))
    nl_ = np.ascontiguousarray(noise(9, 22, 160, 1.2) * .5 + n_fine * .06, F)
    # lost pieces: (x cm, y cm from the top of the sheet, radius cm, remaining height cm)
    for x, y, r, zz in LOST:
        rp = r * 10.24; q = np.ascontiguousarray(np.array([[x * 10.24, y * 10.24, rp, zz * 10.24, rng.normal(0, .28), rng.normal(0, .28), rp * .16, rp * .022]], F)); L.chips(_p_(H), _p_(nl_), _p_(band), N_, N_, _p_(q), 1)
        for _ in range(7): a, d = rng.random() * 6.28, rp * rng.uniform(.2, .8); q2 = q.copy(); q2[0, :3] = [q[0, 0] + np.cos(a) * d, q[0, 1] + np.sin(a) * d, rp * rng.uniform(.25, .5)]; q2[0, 3] = q[0, 3] + rng.uniform(-.06, .12) * rp; q2[0, 4:6] = rng.normal(0, .3, 2); q2[0, 6] = q2[0, 2] * .3; q2[0, 7] = q2[0, 2] * .03; q2 = np.ascontiguousarray(q2); L.chips(_p_(H), _p_(nl_), _p_(band), N_, N_, _p_(q2), 1)
    # cracks: a dark hairline with crumbled lips
    W = Patch(0, 0, 400, 400, 10.24, 0.); C_ = np.zeros_like(H)
    for b, x, y, ang, L_, w in CRACKS:
        P = crack(rng, x * 10.24, y * 10.24, np.radians(ang), L_ * 10.24, BANDS[b]); br = [P]
        if len(P) > 24: k = rng.integers(8, len(P) - 8); br.append(crack(rng, *P[k], np.radians(ang) + rng.choice([-1, 1]) * rng.uniform(.5, 1.0), L_ * 3.6, BANDS[b]))
        for j, P in enumerate(br):
            if len(P) < 4: continue
            for off in (0, -N_, N_): D, S, T = W.dist(np.stack([(P[:, 0] + off) / 10.24, 400 - P[:, 1] / 10.24], 1), 1.6); D *= 10.24; ww = w * (.7 if j else 1) * (1 + .35 * n_mid); ww = ww * np.clip(1 - np.abs(S / max(S[D < 1e3].max(initial=1), 1) - .5) * 1.7, .15, 1); C_ = np.maximum(C_, np.where(D < 1e3, np.clip(1.4 - D / np.maximum(ww, .3), 0, 1), 0)); H -= np.where(D < 1e3, .8 * np.exp(-(D / (3.2 + 1.5 * n_fine.clip(-1, 1))) ** 2), 0).astype(F)
    H -= C_ * 7.; info['crack'] = C_
    # pits: solution holes, thickest where the bed is weak
    d = np.clip(noise(5, 40, 260, 1.2) - .1, 0, None) ** 1.5 + .05; pc = np.cumsum(d.ravel(), dtype=np.float64); idx = np.searchsorted(pc, rng.random(24000) * pc[-1]); ys, xs = np.divmod(idx, N_); r = np.clip(.7 + rng.pareto(2.6, len(idx)) * .8, .7, 6.5); q = np.ascontiguousarray(np.stack([xs + rng.random(len(idx)), ys + rng.random(len(idx)), H[ys, xs] + r * .25, r, np.full(len(idx), .85)], 1).astype(F)); H = np.ascontiguousarray(H, F); L.stamp(_p_(q), len(q), f_(-.5), f_(N_ - .5), f_(1.), N_, N_, _p_(H), 1) if False else _pits(H, q)
    # chisel work left on the grounds and fillets
    flat = np.exp(-(bandG(np.hypot(*np.gradient(H0)), 3., BANDS) / .10) ** 2); y, x = np.mgrid[0:N_, 0:N_].astype(F); ph = (x * .35 + y * .94) / 5.5 + 1.6 * n_low + .5 * n_mid; tool = (np.abs(np.sin(ph)) ** .7 - .6) * np.clip(.6 + n_mid * .7, 0, 1.4); H += (.42 * tool * flat).astype(F)
    # bedding: harder and softer laminae stand and fall by a hair, then grain
    yy = y / N_ * 2 * np.pi; bed = noise(7, 3, 60, 1.0, aniso=(12, 1)); H += (.13 * bed + .5 * n_low + .24 * n_mid + .085 * n_fine).astype(F)
    info.update(n_low=n_low, n_mid=n_mid, n_fine=n_fine, bed=bed, loss=np.clip(H0 - H, 0, 40)); return H, info
def _pits(H, q):
    q = q.copy(); q[:, 1] = q[:, 1]
    for k in range(len(q)):
        cx, cy, z, r, s = q[k]; X0, X1, Y0, Y1 = int(np.ceil(cx - r)), int(cx + r), int(np.ceil(cy - r)), int(cy + r)
        if X0 < 0 or Y0 < 0 or X1 >= N_ or Y1 >= N_: continue
        yy, xx = np.ogrid[Y0:Y1 + 1, X0:X1 + 1]; d = 1 - ((xx - cx) ** 2 + (yy - cy) ** 2) / (r * r); w = H[Y0:Y1 + 1, X0:X1 + 1]; np.minimum(w, np.where(d > 0, z - np.sqrt(np.clip(d, 0, None)) * r * s, 1e9), out=w)
def _p_(a): return a.ctypes.data_as(C.c_void_p)
# the heads a viewer looks at first: (x cm, y cm from the top, radius cm)
FACES = [(37, 259, 7), (92.4, 283, 7), (129, 261, 7), (189, 260, 7), (244, 262, 7), (277, 271, 7), (338, 259, 7), (390, 262, 7)] + [(74 + 100 * i, 71, 7) for i in range(4)] + [(62 + 100 * i, 60, 3) for i in range(4)] + [(94.6 + 99.2 * i, 77, 3.6) for i in range(4)] + [(40 + 80 * i, 168, 10) for i in range(5)]
LOST = [(288.6, 73.4, 1.5, 3.2), (391.6, 75.0, 2.0, 1.2), (109, 56, 1.4, .9), (246.5, 57.5, 2.8, 1.2),               # row 1: two tusk tips, a spear, a banner tail
        (60, 45.6, 2.6, 2.4), (241, 45.0, 3.4, 2.0), (341, 46, 2.2, 2.2), (157, 4.6, 1.8, 1.8), (300, 5, 2.0, 1.6),       # row 0: petal tips
        (143, 118, 3.0, 2.2), (201, 105.5, 2.4, 1.6), (333, 143, 2.4, 1.2),                                            # row 2
        (217, 156, 2.6, 3.4), (281.0, 190.6, 1.6, 1.4), (88, 193, 2.2, 1.6), (120, 177, 2.0, 7.6),                     # row 3: a horn, a fang, garland, a nose
        (95.5, 206, 2.4, 2.8), (255, 219, 2.2, 1.8), (333, 230.5, 2.4, 3.4), (180, 243, 2.0, 1.9),                     # row 4
        (170, 259.6, 1.5, 1.4), (283, 262, 2.6, 2.2), (391, 296, 1.8, 1.4),                                            # row 5
        (17, 330, 2.6, 2.6), (84, 377, 3.0, 2.8), (139, 339, 2.6, 4.4), (176, 372, 2.4, 4.8), (228, 318, 2.6, 2.0), (262, 366, 2.6, 2.2), (378, 306, 2.6, 3.4), (318, 372, 2.2, 4.4)]
CRACKS = [(0, 128, 6, 74, 48, 1.5), (0, 300, 20, 8, 60, 1.2), (1, 28, 70, 25, 70, 1.3), (1, 196, 52, 70, 44, 1.2), (2, 96, 110, -28, 70, 1.4), (2, 352, 104, 64, 45, 1.2), (3, 176, 160, 62, 44, 1.5), (3, 300, 186, -12, 60, 1.2), (8, 40, 262, 50, 60, 1.3), (8, 322, 256, 78, 44, 1.3), (9, 20, 392, -58, 110, 1.6), (9, 214, 304, 66, 100, 1.5), (9, 330, 380, -30, 80, 1.3)]
