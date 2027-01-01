"""Builds the land. python3 build.py [--fast] [--out dir]
Stages: designed macro shape -> stream power incision (4 m, 2 m) -> droplets + thermal (2 m, 1 m, 0.5 m) -> river -> masks -> pack."""
import ctypes, json, os, subprocess, sys, time
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); SCR = os.environ.get('VAJRA_SCRATCH', '/tmp/vajra-terrain'); os.makedirs(SCR, exist_ok=True)
so = os.path.join(SCR, 'liberode.so'); src = os.path.join(HERE, 'erode.c')
if not os.path.exists(so) or os.path.getmtime(so) < os.path.getmtime(src): subprocess.check_call(['gcc', '-O3', '-march=native', '-ffast-math', '-fopenmp', '-shared', '-fPIC', src, '-o', so, '-lm'])
os.environ['VAJRA_ERODE'] = so; os.environ.setdefault('OMP_NUM_THREADS', '3')
import design as D
from design import ss, lerp, fbm, ridged, f32, fp, F, I, U
from scipy.ndimage import gaussian_filter, zoom, map_coordinates
from layout_py import corridor
lib = D._lib; LG = ctypes.c_long
lib.stream_power.argtypes = [fp, fp, I, I, F, F, F, I, ctypes.c_void_p, U]
lib.flow_mfd.argtypes = [fp, I, I, F, F, fp]
lib.droplets.argtypes = [fp, fp, I, I, F, LG, I, I, F, F, F, F, F, ctypes.c_void_p, ctypes.c_void_p, U]
lib.thermal.argtypes = [fp, fp, I, I, F, I, F, ctypes.c_void_p]
lib.skyvis.argtypes = [fp, I, I, F, I, F, fp]
FAST = '--fast' in sys.argv; T0 = time.time()
def log(*a): print(f'[{time.time() - T0:6.1f}s]', *a, flush=True)
P = lambda a: None if a is None else a.ctypes.data_as(ctypes.c_void_p)
X0, X1, Z0, Z1 = -640, 640, -1280, 256
FX0, FX1, FZ0, FZ1 = -4096, 4096, -4608, 3584

def grid(x0, x1, z0, z1, dx): return np.meshgrid(np.arange(x0, x1 + dx * .5, dx), np.arange(z0, z1 + dx * .5, dx))
def up(a, shape): # smooth 2x style resample on node grids
    z = np.linspace(0, a.shape[0] - 1, shape[0]); x = np.linspace(0, a.shape[1] - 1, shape[1]); return map_coordinates(a, np.meshgrid(z, x, indexing='ij'), order=3, mode='nearest').astype(np.float32)
def spl(h, K, dx, dt, it, m=.45, seed=1): h = f32(h).copy(); lib.stream_power(h, f32(K), h.shape[1], h.shape[0], dx, m, dt, it, None, seed); return h
def drops(h, soft, dx, per_m2, life, rad, cap, er, dr, evap, flow, dep, seed, inertia=.35):
    h = f32(h).copy(); n = int(per_m2 * h.size * dx * dx * (.25 if FAST else 1)); lib.droplets(h, f32(soft), h.shape[1], h.shape[0], dx, n, life, rad, inertia, cap, er, dr, evap, P(flow), P(dep), seed); return h
def therm(h, tal, dx, it, rate=.5, dep=None): h = f32(h).copy(); lib.thermal(h, f32(tal), h.shape[1], h.shape[0], dx, it, rate, P(dep)); return h

def rock(X, Z, h):
    """Talus tangent from warped, tilted strata: hard gneiss bands stand as cliffs, soft bands and low ground slump."""
    b = h + .16 * X - .10 * Z + 16 * fbm(X, Z, 210, 4, .5, 301); s = .5 + .5 * np.sin(b * 2 * np.pi / 23 + 2.2 * fbm(X, Z, 90, 3, .5, 302)); s2 = .5 + .5 * np.sin(b * 2 * np.pi / 7.3); hard = .72 * s + .28 * s2
    hi = ss(38, 120, h); t = lerp(.55, .85, hi) + lerp(.35, 2.7, hi) * ss(.34, .66, hard); return t, hard

def ledges(X, Z, h, dx, a1, a2):
    """Step the steep rock along its strata: cliff bands with ledges between them, and ribs down the fall line."""
    gx = np.gradient(h, dx, axis=1); gz = np.gradient(h, dx, axis=0); sl = ss(.62, 1.25, np.hypot(gx, gz)) * ss(34, 90, h)
    b = h + .16 * X - .10 * Z + 16 * fbm(X, Z, 210, 4, .5, 301); p = b * 2 * np.pi / 23 + 2.2 * fbm(X, Z, 90, 3, .5, 302); q = b * 2 * np.pi / 7.3 + 1.5 * fbm(X, Z, 30, 3, .5, 303); w = .6 + .8 * np.clip(fbm(X, Z, 60, 3, .5, 304) + .3, 0, 1)
    return h + sl * w * (a1 * np.sin(p) + a2 * np.sin(q))

def base_stage():
    c = os.path.join(SCR, 'far.npy')
    X, Z = grid(FX0, FX1, FZ0, FZ1, 8.0); f = D.fields(X, Z); h = D.macro(X, Z, f); h, _ = D.carve_river(h, X, Z, f); log('far macro', h.min(), h.max())
    K = .9 * (1 + .5 * fbm(X, Z, 700, 3, .5, 311)); keep = h.copy(); core = ss(500, 200, np.abs(X)) * ss(-1150, -900, Z) * ss(200, 0, Z)
    for k in range(5): h = spl(h, K * .055, 8, 1.0, 5, .5, 41 + k); h = h + gaussian_filter(keep - h, 14) * .85
    h = lerp(h, keep, core); d = np.zeros(h.shape, np.float32); flow = np.zeros(h.shape, np.float32)
    h = therm(h, np.full(h.shape, .95) + .5 * ss(150, 400, h), 8, 40, .5, d); h = drops(h, np.ones(h.shape), 8, .012, 50, 1, 1.4, .35, .3, .02, flow, d, 5); h, _ = D.carve_river(h, X, Z, f)
    h = therm(h, np.full(h.shape, 1.15), 8, 12, .5, d); np.save(c, h); log('far eroded', h.min(), h.max()); return f32(h)

def core_stage():
    X, Z = grid(X0, X1, Z0, Z1, 2.0); f = D.fields(X, Z); m = D.macro(X, Z, f); m, _ = D.carve_river(m, X, Z, f); log('core macro')
    soft = lerp(1.0, .55, ss(120, 280, m)); K = .05 * soft * (1 + .5 * fbm(X, Z, 160, 3, .5, 312)) * lerp(.16, 1, ss(12, 62, m)) * lerp(.45, 1, ss(20, 160, f['dist'])); keepz = np.maximum(f['w'], 0)
    h4 = f32(m[::2, ::2]); K4 = K[::2, ::2]; m4 = h4.copy()
    for k in range(6): h4 = spl(h4, K4 * 1.0, 4, 1.0, 5, .5, 61 + k); h4 = h4 + gaussian_filter(m4 - h4, 9) * .88
    log('stream power 4 m'); h = m + up(h4 - m4, m.shape)
    for k in range(3): h = spl(h, K * .75, 2, 1.0, 3, .5, 81 + k); h = h + gaussian_filter(m - h, 9) * .6
    log('stream power 2 m'); dep = np.zeros(h.shape, np.float32); flow = np.zeros(h.shape, np.float32)
    h += ss(60, 130, h) * 6.5 * (ridged(X, Z, 62, 5, .55, 1.4, 318) - .5); h = ledges(X, Z, h, 2, 3.2, .9); tal, _ = rock(X, Z, h); h = therm(h, tal, 2, 40, .5, dep); h = drops(h, soft, 2, .35, 64, 2, 1.6, .3, .25, .015, flow, dep, 7); tal, _ = rock(X, Z, h); h = therm(h, tal, 2, 40, .5, dep); log('droplets, thermal 2 m')
    # 1 m
    X, Z = grid(X0, X1, Z0, Z1, 1.0); h = up(h, X.shape); dep = up(dep, X.shape); flow1 = np.zeros(h.shape, np.float32); hi = ss(35, 110, h)
    h += hi * (3.2 * (ridged(X, Z, 38, 5, .55, 1.3, 321) - .5) + .9 * fbm(X, Z, 9, 4, .5, 322)) + (1 - hi) * .35 * fbm(X, Z, 14, 4, .5, 323)
    h = ledges(X, Z, h, 1, 1.6, .9); tal, _ = rock(X, Z, h); h = therm(h, tal, 1, 30, .5, dep); so = lerp(1.0, .6, hi); h = drops(h, so, 1, .9, 70, 2, 1.5, .3, .22, .015, flow1, dep, 9); tal, _ = rock(X, Z, h); h = therm(h, tal, 1, 24, .5, dep); log('1 m')
    f = D.fields(X, Z); h, river = D.carve_river(h, X, Z, f); h = lerp(h, f['y'], f['w']); log('river', h.min(), h.max())
    # 0.5 m: gullies, rills and crisp ledges
    XX, ZZ = grid(X0, X1, Z0, Z1, .5); hh = up(h, XX.shape); hi = ss(35, 110, hh); tal, hard = rock(XX, ZZ, hh); gx = np.gradient(hh, .5, axis=1); gz = np.gradient(hh, .5, axis=0); sl = ss(.55, 1.3, np.hypot(gx, gz)); del gx, gz
    hh += sl * hi * (1.1 * (ridged(XX, ZZ, 11, 4, .55, 1.2, 331) - .5) + .8 * (hard - .5)) + .10 * fbm(XX, ZZ, 5, 4, .55, 332); hh = therm(hh, tal * 1.12, .5, 16, .5)
    fl = np.zeros(hh.shape, np.float32); dp = np.zeros(hh.shape, np.float32); hh = drops(hh, np.full(hh.shape, .8), .5, 1.1, 80, 1, 1.3, .28, .25, .012, fl, dp, 13); hh = therm(hh, tal * 1.25, .5, 6, .5); log('0.5 m', hh.shape)
    return X, Z, f, h, hh, river, flow1, dep, fl, dp

def main():
    far = base_stage(); X, Z, f, h1, hh, river, flow1, dep, fl, dp = core_stage()
    h = gaussian_filter(hh, .55)[::2, ::2].astype(np.float64); fl = gaussian_filter(fl, 1.0)[::2, ::2]; dp = gaussian_filter(dp, 1.0)[::2, ::2]
    # meet the far map exactly on the border: its nodes are 8 m apart, so the border is linear between them
    fc = far[(Z0 - FZ0) // 8:(Z1 - FZ0) // 8 + 1, (X0 - FX0) // 8:(X1 - FX0) // 8 + 1]; zz = np.linspace(0, fc.shape[0] - 1, h.shape[0]); xx = np.linspace(0, fc.shape[1] - 1, h.shape[1]); fl1 = map_coordinates(fc, np.meshgrid(zz, xx, indexing='ij'), order=1); fl3 = map_coordinates(fc, np.meshgrid(zz, xx, indexing='ij'), order=3)
    e = np.minimum(np.minimum(X - X0, X1 - X), np.minimum(Z - Z0, Z1 - Z)); h = lerp(fl1, lerp(fl3 + 1.5 * fbm(X, Z, 12, 4, .55, 341), h, ss(6, 90, e)), ss(0, 9, e)); far[(Z0 - FZ0) // 8:(Z1 - FZ0) // 8 + 1, (X0 - FX0) // 8:(X1 - FX0) // 8 + 1] = h[::8, ::8]
    finish(X, Z, f, h, far, river, fl, dep + 2 * dp)

def settle(X, Z, f, h):
    """The hermitage stands on open plain. Erosion cuts a ring of rills round its level pad; take them out and let the ground run on, except towards the river."""
    ra = np.hypot(X, Z) + 24 * fbm(X, Z, 90, 4, .5, 61); w = (1 - ss(70, 140, ra)) * ss(4, 34, f['rd']) * ss(4, 30, f['td'])
    return lerp(h, .10 + .75 * fbm(X, Z, 42, 4, .5, 62) + .22 * fbm(X, Z, 9, 3, .5, 63) + np.maximum(ra - 60, 0) * .010, w), w

def crag(X, Z, f, h):
    """The summit pad stands on a hill the erosion leaves round: cut its flanks into buttresses, gullies and ledges. Nothing within 3 m of walkable ground moves."""
    R = np.hypot(X, Z + 560); rr = R + 15 * (ridged(X, Z, 34, 4, .5, 1.3, 76) - .5) + 6 * fbm(X, Z, 17, 4, .55, 77); c = np.where(R < 130, 59.5 - 1.12 * np.maximum(rr - 43, 0) + 7 * ss(70, 120, R), -50.0) # the mountain comes up to meet the pad instead of leaving it on a drum
    h = np.logaddexp(h / 3.0, c / 3.0) * 3.0; m = ss(3, 18, f['dist']) * ss(14, 36, h) * ss(165, 100, R); wx = X + 7 * fbm(X, Z, 40, 3, .5, 71); wz = Z + 7 * fbm(X, Z, 40, 3, .5, 72)
    h = h + m * (7 * (ridged(wx, wz, 30, 4, .5, 1.3, 73) - .45) + 3.4 * (ridged(wx, wz, 10, 4, .55, 1.2, 74) - .5)); d = np.zeros(h.shape, np.float32)
    k = h + .12 * X - .08 * Z + 5 * fbm(X, Z, 60, 3, .5, 75); h = h + m * (1.1 * np.sin(k * 2 * np.pi / 7.5) + .5 * np.sin(k * 2 * np.pi / 2.9)); return lerp(h, therm(h, np.full(h.shape, 1.9), 1, 10, .5, d), m)

def finish(X, Z, f, h, far, river, fl, dn, old=None):
    pre = h.astype(np.float32); h = crag(X, Z, f, h); h, w = settle(X, Z, f, h); far[(Z0 - FZ0) // 8:(Z1 - FZ0) // 8 + 1, (X0 - FX0) // 8:(X1 - FX0) // 8 + 1] = h[::8, ::8]; nat = h.copy(); hf = lerp(nat, f['y'], f['w']); log('height', hf.min(), hf.max(), 'far', far.min(), far.max())
    # masks
    A = np.empty(h.shape, np.float32); lib.flow_mfd(f32(gaussian_filter(hf, 1.2)), h.shape[1], h.shape[0], 1.0, 1.6, A); A = np.clip(np.log(A) / np.log(40000), 0, 1) * .75; calm = 1 - .75 * np.maximum(w, f['w'])
    if old is None: flow = A + .25 * np.clip(np.log1p(fl) / 5.5, 0, 1); depm = np.clip(gaussian_filter(np.clip(dn, 0, None), 1.0) / 2.2, 0, 1) ** .6
    else: flow, depm = lerp(old['flow'], A, w), old['dep']
    flow = flow * calm; depm = lerp(depm, .35 + .3 * fbm(X, Z, 30, 3, .5, 64), w)
    cav = np.clip(.5 + (gaussian_filter(hf, 5) - hf) * .22 + (gaussian_filter(hf, 1.5) - hf) * .9, 0, 1) # >0.5 hollows, <0.5 edges
    ao = np.empty(h.shape, np.float32); lib.skyvis(f32(hf), h.shape[1], h.shape[0], 1.0, 16, 420.0, ao); log('masks')
    np.savez(os.path.join(SCR, 'terrain.npz'), nat=nat.astype(np.float32), hf=hf.astype(np.float32), far=far, flow=flow.astype(np.float32), dep=np.clip(depm, 0, 1).astype(np.float32), cav=cav.astype(np.float32), ao=ao, river=river.astype(np.float32), pre=pre); log('saved')

def again():
    """--finish: only the last stage, from the previous result."""
    o = dict(np.load(os.path.join(SCR, 'terrain.npz'))); X, Z = grid(X0, X1, Z0, Z1, 1.0); finish(X, Z, D.fields(X, Z), o.get('pre', o['nat']).astype(np.float64), o['far'], o['river'], None, None, o)

again() if '--finish' in sys.argv else main()
if '--nopack' not in sys.argv: import pack
