# Simulations -> flipbook sheets. Six directional light responses, opacity, emission and motion vectors, marched directly through the voxel grids (no renderer needed).
#   python3 pipeline/fx/books.py <sim dir> <out dir> [--preview book]        then pipeline/fx/pack.sh
# Sheet: 2 columns x 3 rows of books, 8 x 8 frames each, 128 px a frame: 2048 x 3072.
#   fx_book_a  rgb light from the right, the top, behind      a opacity
#   fx_book_b  rgb light from the left, below, the viewer     a emission (fire) or brightness of spray
#   fx_book_m  rg  motion to the next frame, 0.5 = none, scale per book in books.json (half size)
import numpy as np, sys, os, json
from PIL import Image
from scipy import ndimage as ndi
SIM, OUT = sys.argv[1], sys.argv[2]; T = 128; G = 8; N = G * G
BOOKS = ['puff', 'billow', 'wisp', 'flame', 'fireball', 'splash']      # index = id used in the shader: column i % 2, row i // 2
K = dict(puff=24, billow=22, wisp=26, flame=16, fireball=22, splash=46)    # optical depth of one unit of density over the whole box

ZOOM = dict(puff=(1.5, 0.0), billow=(1.3, 0.05), fireball=(1.45, 0.02))   # the part of the box that is used: magnification, centre above the middle
def crop(v, k, up):
    n = v.shape[1]; w = int(round(n / k / 2)) * 2; a = (n - w) // 2; c = min(n - w, max(0, a + int(round(up * n)))); return v[:, a:a + w, a:a + w, c:c + w]

def window(s):
    r = [np.clip(np.minimum(np.arange(n) + 0.5, n - np.arange(n) - 0.5) / (n * 0.09), 0, 1) for n in s]; r = [a * a * (3 - 2 * a) for a in r]
    return (r[0][:, None, None] * r[1][None, :, None] * r[2][None, None, :]).astype(np.float32)

def light(D, ax, rev, k):
    """Light arriving along an axis: single scattering plus two softened octaves for what bounces about inside."""
    a = np.flip(D, ax) if rev else D; t = (np.cumsum(a, ax) - 0.5 * a) * k; t = np.flip(t, ax) if rev else t
    return 0.55 * np.exp(-t) + 0.28 * np.exp(-0.35 * t) + 0.17 * np.exp(-0.11 * t)

def fill(img, a):
    """Spread colour into empty pixels so that filtering and mips never pull in black."""
    o = img.copy(); w = np.clip(a * 8, 0, 1); acc = img * w[..., None]; ww = w.copy(); res = acc.copy(); rw = ww.copy()
    for s in (1.5, 4, 10, 30):
        b = np.stack([ndi.gaussian_filter(acc[..., c], s) for c in range(img.shape[2])], -1); bw = ndi.gaussian_filter(ww, s); k = np.clip(1 - rw, 0, 1)[..., None]
        res += k * b / np.maximum(bw, 1e-6)[..., None] * (bw > 1e-5)[..., None]; rw = np.maximum(rw, np.clip(bw * 50, 0, 1))
    return np.clip(res, 0, 1)

def size(img, n):
    if img.shape[0] == n: return img
    z = n / img.shape[0]
    if z < 1: img = ndi.gaussian_filter(img, [0.5 / z * 0.8, 0.5 / z * 0.8] + [0] * (img.ndim - 2))
    return ndi.zoom(img, [z, z] + [1] * (img.ndim - 2), order=1, grid_mode=True, mode='nearest')

def load(name):
    z = np.load(os.path.join(SIM, name + '.npz')); return {k: z[k] for k in z.files}

def flat(z):
    """A book that was simulated in two dimensions: it only glows."""
    E = z['em2'].astype(np.float32); V = z['vel2'].astype(np.float32); up = lambda q: np.flipud(np.swapaxes(q, 0, 1)); zr = (T - 0.5 - np.arange(T)) / T * 2; root = np.clip((zr - 0.05) / 0.24, 0, 1); root = (root * root * (3 - 2 * root))[:, None]; EM = np.stack([size(up(e), T) * root for e in E]); EM = np.clip(EM / np.percentile(EM[EM > 0.05], 99.5), 0, 1); MV = np.stack([size(ndi.gaussian_filter(up(v), [2, 2, 0]), T) for v in V]); A = np.full((N, T, T, 3), 0.4, np.float32); AL = np.clip(EM * 0.6, 0, 1); MV, r = motion('flame', MV, EM); return A, A.copy(), AL, EM, MV, r

def motion(name, MV, src):
    """Velocity units -> tile widths per frame: the scale that best carries each frame into the next."""
    sc = 0
    if MV.any():
        yy, xx = np.mgrid[0:T, 0:T].astype(np.float32); pick = list(range(2, N - 2, 5)); base = np.percentile(np.abs(MV), 99.5) + 1e-9; best = 1e9
        for px in np.linspace(0, 14, 57):
            e = 0; g = px / base
            for f in pick: m = MV[f] * g; e += np.abs(ndi.map_coordinates(src[f], [yy + m[..., 1], xx - m[..., 0]], order=1, mode='nearest') - src[f + 1]).mean()
            if e < best: best, sc = e, g
        print(name, 'motion: %.2f px per frame at the fast end' % (sc * base), flush=True)
    MV = MV * (sc / T); r = max(np.percentile(np.abs(MV), 99.9), 1e-4); return np.clip(MV / r, -1, 1) * 0.5 + 0.5, float(r)

def render(name):
    z = load(name); k0 = K[name]
    if 'em2' in z: return flat(z)
    if name in ZOOM: z = {k: crop(v, *ZOOM[name]) for k, v in z.items()}
    D0 = z['density']; n = D0.shape[1]; win = window(D0.shape[1:]); A = np.zeros((N, T, T, 3), np.float32); B = A.copy(); AL = np.zeros((N, T, T), np.float32); EM = AL.copy(); MV = np.zeros((N, T, T, 2), np.float32)
    for f in range(N):
        D = np.clip(D0[f].astype(np.float32), 0, 4) * win; k = k0 / n
        fl = np.clip(z['flame'][f].astype(np.float32), 0, 8) * win if 'flame' in z else None
        op = 1 - np.exp(-k * D); Tv = np.exp(-k * (np.cumsum(D, 1) - D)); w = Tv * op; a = w.sum(1); W = np.maximum(a, 1e-5)
        L = [light(D, 0, True, k), light(D, 2, True, k), light(D, 1, True, k), light(D, 0, False, k), light(D, 2, False, k), light(D, 1, False, k)]  # right, top, back, left, bottom, front
        m = [((w * l).sum(1) / W) for l in L]; to = lambda q: np.flipud(q.T)   # x right, z up -> rows from the top
        im = np.stack([to(q) for q in m], -1); al = to(a); em = np.zeros_like(al)
        if fl is not None: em = to((Tv * fl).sum(1) / n)
        if 'spark' in z: em = to((Tv * z['spark'][f].astype(np.float32) * win).sum(1))
        pw = size(np.concatenate([im * al[..., None], al[..., None], em[..., None]], -1), T); al = np.clip(pw[..., 6], 0, 1); im = pw[..., :6] / np.maximum(al, 1e-4)[..., None]
        vis = np.maximum(al, 0)
        im = fill(np.clip(im, 0, 1), vis); A[f] = im[..., :3]; B[f] = im[..., 3:]; AL[f] = al; EM[f] = pw[..., 7]
        if 'velocity' in z:
            V = z['velocity'][f].astype(np.float32); q = V.shape[0] / n; ws = ndi.zoom(w + (fl * 0.15 if fl is not None else 0), q, order=1, grid_mode=True, mode='nearest') if q != 1 else w; s = np.maximum(ws.sum(1), 1e-5)
            vx = to((ws * V[..., 0]).sum(1) / s); vz = to((ws * V[..., 2]).sum(1) / s); wm = to(ws.sum(1)); mv = size(np.stack([vx * wm, vz * wm, wm], -1), T); mw = np.maximum(mv[..., 2], 1e-5)
            mm = np.stack([mv[..., 0] / mw, mv[..., 1] / mw], -1); ok = np.clip(mv[..., 2] * 40, 0, 1)
            for s in (2, 6, 20): b = np.stack([ndi.gaussian_filter(mm[..., c] * ok, s) for c in (0, 1)], -1) / np.maximum(ndi.gaussian_filter(ok, s), 1e-5)[..., None]; mm = np.where(ok[..., None] > 0.05, mm, b)
            MV[f] = np.stack([ndi.gaussian_filter(mm[..., c], 1.0) for c in (0, 1)], -1)
        if f % 16 == 0: print(name, f, 'peak alpha %.2f' % al.max(), flush=True)
    if EM.max() > 0: EM /= np.percentile(EM[EM > 0.02 * EM.max()], 99.3); EM = np.clip(EM, 0, 1)
    MV, r = motion(name, MV, AL); return A, B, AL, EM, MV, r

def tile(x): return np.concatenate([np.concatenate([x[r * G + c] for c in range(G)], 1) for r in range(G)], 0)

def preview(name, A, B, AL, EM):
    L = np.array([1.0, 0.75, 0.25, 0.10, 0.10, 0.35]); im = np.concatenate([A, B], -1)[::5][:12]; al = AL[::5][:12]; em = EM[::5][:12]
    lit = (im * L).sum(-1) * 0.62; rgb = np.stack([lit * 1.0, lit * 0.93, lit * 0.84], -1); bg = np.array([0.12, 0.14, 0.18]); c = bg * (1 - al[..., None]) + rgb * al[..., None]
    c += em[..., None] * np.array([2.2, 0.85, 0.2]) if name != 'splash' else em[..., None] * 0.6
    s = np.concatenate([np.concatenate(list(c[i * 6:(i + 1) * 6]), 1) for i in range(2)], 0); Image.fromarray((np.clip(s, 0, 1) ** 0.4545 * 255).astype(np.uint8)).resize((s.shape[1], s.shape[0])).save(os.path.join(OUT, 'preview_' + name + '.png'))

os.makedirs(OUT, exist_ok=True); only = sys.argv[sys.argv.index('--preview') + 1].split(',') if '--preview' in sys.argv else None; cache = os.path.join(OUT, 'books'); os.makedirs(cache, exist_ok=True)
for b in BOOKS:
    f = os.path.join(SIM, b + '.npz'); c = os.path.join(cache, b + '.npz')
    if (only and b not in only) or not os.path.exists(f) or (not only and os.path.exists(c) and os.path.getmtime(c) > max(os.path.getmtime(f), os.path.getmtime(__file__))): continue
    A, B, AL, EM, MV, r = render(b); preview(b, A, B, AL, EM); np.savez_compressed(c, A=A.astype(np.float16), B=B.astype(np.float16), AL=AL.astype(np.float16), EM=EM.astype(np.float16), MV=MV.astype(np.float16), r=r)
if only: sys.exit()
W, H = 2 * G * T, 3 * G * T; a = np.zeros((H, W, 4), np.float32); b_ = a.copy(); mv = np.full((H, W, 2), 0.5, np.float32); meta = {}
for i, name in enumerate(BOOKS):
    c = os.path.join(cache, name + '.npz')
    if not os.path.exists(c): print('missing', name); continue
    z = np.load(c); y, x = (i // 2) * G * T, (i % 2) * G * T; s = np.s_[y:y + G * T, x:x + G * T]
    a[s] = np.concatenate([tile(z['A'].astype(np.float32)), tile(z['AL'].astype(np.float32))[..., None]], -1); b_[s] = np.concatenate([tile(z['B'].astype(np.float32)), tile(z['EM'].astype(np.float32))[..., None]], -1); mv[s] = tile(z['MV'].astype(np.float32)); meta[name] = dict(id=i, motion=round(float(z['r']), 5))
q = lambda v: (np.clip(v, 0, 1) * 255 + 0.5).astype(np.uint8)
Image.fromarray(q(np.sqrt(a[..., :3])) if False else q(a), 'RGBA').save(os.path.join(OUT, 'fx_book_a.png')); Image.fromarray(q(b_), 'RGBA').save(os.path.join(OUT, 'fx_book_b.png'))
m2 = mv.reshape(H // 2, 2, W // 2, 2, 2).mean((1, 3)); Image.fromarray(q(np.concatenate([m2, np.zeros_like(m2[..., :1])], -1)), 'RGB').save(os.path.join(OUT, 'fx_book_m.png')); json.dump(meta, open(os.path.join(OUT, 'books.json'), 'w')); print(meta)
