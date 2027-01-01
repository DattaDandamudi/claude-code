"""Texture maths shared by the material recipes: colour, periodic noise, height -> normal/AO, grading. All images wrap."""
import numpy as np, os
from PIL import Image
from scipy import fft as sfft
from scipy.spatial import cKDTree
Image.MAX_IMAGE_PIXELS = None
F = np.float32
W = 3  # worker threads

# ---------------------------------------------------------------- io
def rgb(path, n=None):
    im = Image.open(path).convert('RGB')
    if n and im.size != (n, n): im = im.resize((n, n), Image.LANCZOS)
    return np.asarray(im, F) / 255
def gray(path, n=None):
    im = Image.open(path); a = np.asarray(im)
    a = a.astype(F) / (65535 if a.dtype != np.uint8 else 255)
    if a.ndim == 3: a = a[..., 0]
    return resize(a, n) if n else a
def save(path, a):
    a = np.clip(a, 0, 1) * 255
    a = a + (np.random.default_rng(1).random(a.shape[:2], F)[..., None] if a.ndim == 3 else np.random.default_rng(1).random(a.shape, F)) - .5  # dither before 8 bit
    Image.fromarray(np.clip(np.round(a), 0, 255).astype(np.uint8)).save(path, compress_level=1)
def resize(a, n, f=Image.LANCZOS):
    if a.shape[0] == n: return a.astype(F)
    if a.ndim == 2: return np.asarray(Image.fromarray(a.astype(F), 'F').resize((n, n), f), F)
    return np.stack([resize(a[..., i], n, f) for i in range(a.shape[2])], -1)

# ---------------------------------------------------------------- colour
s2l = lambda c: np.where(c <= .04045, c / 12.92, ((np.maximum(c, 0) + .055) / 1.055) ** 2.4).astype(F)
l2s = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - .055).astype(F)
M1 = np.array([[.4122214708, .5363325363, .0514459929], [.2119034982, .6806995451, .1073969566], [.0883024619, .2817188376, .6299787005]], F)
M2 = np.array([[.2104542553, .7936177850, -.0040720468], [1.9779984951, -2.4285922050, .4505937099], [.0259040371, .7827717662, -.8086757660]], F)
def oklab(srgb): return np.cbrt(np.maximum(s2l(srgb) @ M1.T, 0)) @ M2.T
def unlab(lab): return l2s(np.clip(((lab @ np.linalg.inv(M2).T.astype(F)) ** 3) @ np.linalg.inv(M1).T.astype(F), 0, 1))
def hexc(h): h = h.lstrip('#'); return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)], F)
def lin(h): return s2l(hexc(h))

def grade(c, target, contrast=1., sat=1., flatten=0., sigma=.12, clip=.98):
    """Re-centre an sRGB image on `target` (hex) in Oklab. flatten removes that share of the low-frequency luminance/tint so the tile does not show."""
    L = oklab(c)
    if flatten: L = L - flatten * (blur(L, sigma * c.shape[0]) - L.mean((0, 1)))
    m = L.mean((0, 1)); t = oklab(hexc(target)[None])[0]
    o = (L - m) * np.array([contrast, sat, sat], F) + t
    o[..., 0] = np.clip(o[..., 0], .13, clip)
    return unlab(o)
def mix(a, b, t):
    a = np.asarray(a, F); b = np.asarray(b, F)
    if a.ndim in (1, 3) or b.ndim in (1, 3): t = t[..., None] if np.ndim(t) == 2 else t
    return a + (b - a) * t
def smooth(e0, e1, x): t = np.clip((x - e0) / (e1 - e0), 0, 1); return (t * t * (3 - 2 * t)).astype(F)
sat01 = lambda x: np.clip(x, 0, 1).astype(F)
def norm01(a, p=.2): lo, hi = np.percentile(a[::4, ::4], [p, 100 - p]); return sat01((a - lo) / (hi - lo + 1e-9))

# ---------------------------------------------------------------- periodic filters and noise
_k = {}
def _freq(n):
    if n not in _k: _k[n] = (np.fft.fftfreq(n, 1 / n).astype(F)[:, None], np.fft.rfftfreq(n, 1 / n).astype(F)[None])
    return _k[n]
def _apply(a, H): return sfft.irfft2(sfft.rfft2(a.astype(F), workers=W) * H, s=a.shape, workers=W).astype(F)
def blur(a, sx, sy=None):
    if a.ndim == 3: return np.stack([blur(a[..., i], sx, sy) for i in range(a.shape[2])], -1)
    n = a.shape[0]; ky, kx = _freq(n); sy = sx if sy is None else sy
    return _apply(a, np.exp(-2 * (np.pi / n) ** 2 * ((kx * sx) ** 2 + (ky * sy) ** 2)).astype(F))
def noise(n, seed, beta=2., lo=1, hi=None, ax=1., ay=1.):
    """Gaussian spectral noise, std 1. Amplitude ~ k^-beta/2 between lo and hi cycles per tile; ax, ay stretch the frequency axes."""
    ky, kx = _freq(n); k = np.sqrt((kx * ax) ** 2 + (ky * ay) ** 2); k[0, 0] = 1
    H = k ** (-beta / 2); hi = hi or n / 2
    H = H * (1 - np.exp(-(k / lo) ** 4)) * np.exp(-(k / hi) ** 4); H[0, 0] = 0
    a = _apply(np.random.default_rng(seed).standard_normal((n, n), F), H.astype(F))
    return (a / a.std()).astype(F)
def grid(n):
    x = (np.arange(n, dtype=F) + .5) / n
    return np.meshgrid(x, x)  # u (columns), v (rows, down)
def worley(n, cells, seed, jitter=1., k=2, warp=None, cy=None):
    """Periodic cellular noise. cells across, cy down. Returns distances (n,n,k) in cell units, ids (n,n,k), points."""
    cy = cy or cells; r = np.random.default_rng(seed)
    gx, gy = np.meshgrid(np.arange(cells), np.arange(cy))
    P = np.stack([(gx + .5 + (r.random(gx.shape) - .5) * jitter), (gy + .5 + (r.random(gx.shape) - .5) * jitter)], -1).reshape(-1, 2)
    box = np.array([cells, cy], float); P = P % box
    u, v = grid(n)
    if warp is not None: u = u + warp[0]; v = v + warp[1]
    Q = np.stack([(u % 1) * cells, (v % 1) * cy], -1).reshape(-1, 2) % (box - 1e-6)
    d, i = cKDTree(P, boxsize=box).query(Q, k=k, workers=W)
    return d.reshape(n, n, k).astype(F), i.reshape(n, n, k), P
def rand_per(ids, seed, m=1): r = np.random.default_rng(seed).random((ids.max() + 1, m), F); return r[ids][..., 0] if m == 1 else r[ids]
def strokes(n, count, seed, length=(.05, .3), width=(1, 2), angle=(0, np.pi), curve=.0, amp=(.3, 1)):
    """Antialiased wrapping scratches, 0..1."""
    from PIL import ImageDraw
    r = np.random.default_rng(seed); pad = n // 2
    im = Image.new('L', (n * 2, n * 2)); d = ImageDraw.Draw(im); out = np.zeros((n, n), F)
    for i in range(count):
        a = r.uniform(*angle); L = r.uniform(*length) * n; x, y = r.random(2) * n + pad; c = r.normal(0, curve); m = max(2, int(L / 24)); pts = [(x, y)]
        for _ in range(m): x += np.cos(a) * L / m; y += np.sin(a) * L / m; a += c / m; pts.append((x, y))
        d.line(pts, fill=int(255 * r.uniform(*amp)), width=int(r.integers(width[0], width[1] + 1)))
    a = np.asarray(im, F) / 255
    for oy in (-n, 0, n):
        for ox in (-n, 0, n):
            y0, x0 = pad + oy, pad + ox; ys, xs = max(0, y0), max(0, x0); ye, xe = min(2 * n, y0 + n), min(2 * n, x0 + n)
            if ye > ys and xe > xs: s = out[ys - y0:ye - y0, xs - x0:xe - x0]; np.maximum(s, a[ys:ye, xs:xe], out=s)
    return blur(out, .6)

# ---------------------------------------------------------------- height -> surface maps. Heights in metres, tile = metres per repeat
def slopes(h, tile):
    t = tile / h.shape[0]
    return ((np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * t)).astype(F), ((np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * t)).astype(F)  # d/dcol, d/drow
def from_slopes(sx, sy):
    l = 1 / np.sqrt(1 + sx * sx + sy * sy); return np.stack([-sx * l, sy * l, l], -1).astype(F)  # OpenGL: +Y is up the image
def to_slopes(n): z = np.maximum(n[..., 2], .08); return -n[..., 0] / z, n[..., 1] / z
def normal(h, tile, k=1.): sx, sy = slopes(h, tile); return from_slopes(sx * k, sy * k)
def dec(n): n = n * 2 - 1; return n / np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-6)
enc = lambda n: n * .5 + .5
def nsize(n, m):
    if n.shape[0] == m: return n
    n = resize(n, m); return n / np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-6)
def nadd(n, h, tile, k=1.):
    """Add the relief of height h to normal map n."""
    a, b = to_slopes(n); sx, sy = slopes(h, tile); return from_slopes(a + sx * k, b + sy * k)
def nscale(n, k): a, b = to_slopes(n); return from_slopes(a * k, b * k)
def ao(h, tile, radius, strength=1., dirs=8, steps=6):
    """Horizon ambient occlusion of a wrapping height field, at half resolution."""
    n = h.shape[0]; m = n // 2 if n >= 1024 else n; H = resize(h, m, Image.BOX); px = tile / m; rp = radius / px; o = np.zeros((m, m), F)
    for i in range(dirs):
        a = (i + .5) * 2 * np.pi / dirs; mx = np.zeros((m, m), F)
        for s in range(1, steps + 1):
            r = max(1., rp * (s / steps) ** 1.7); dx, dy = int(round(np.cos(a) * r)), int(round(np.sin(a) * r)); d = np.hypot(dx, dy)
            if d == 0: continue
            np.maximum(mx, (np.roll(H, (-dy, -dx), (0, 1)) - H) / (d * px) * (1 - .5 * s / steps), out=mx)
        o += mx / np.sqrt(1 + mx * mx)
    return resize(sat01(1 - strength * o / dirs), n, Image.BICUBIC)
def arm(a, r, m): z = lambda x, n: np.broadcast_to(np.asarray(x, F), (n, n)); n = max(np.shape(q)[0] if np.ndim(q) else 1 for q in (a, r, m)); return np.stack([z(a, n), z(r, n), z(m, n)], -1)
