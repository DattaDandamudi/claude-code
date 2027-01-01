# Marks atlas: python3 pipeline/fx/decals.py <out dir>   -> fx_decals.png, 4 x 2 tiles of 512 px. RG tangent normal, B mask, A heat (or height). All procedural.
import numpy as np, sys, os
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
OUT = sys.argv[1]; T = 512; S = 2; yy, xx = (np.mgrid[0:T, 0:T] + 0.5) / T * 2 - 1; R = np.hypot(xx, yy); TH = np.arctan2(yy, xx)
def noise(rng, f, octv=5, p=0.55):
    a = np.zeros((T, T)); k = 1; s = 0
    for o in range(octv): n = max(2, int(f * 2 ** o)); g = rng.random((n + 3, n + 3)); a += k * ndi.zoom(g, (T + 8) / (n + 1), order=3)[:T, :T]; s += k; k *= p
    a = a / s; return (a - a.min()) / (a.max() - a.min())
def sm(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def rays(rng, f, turn): n = noise(rng, f, 4); q = T * (0.34 + turn * np.clip(R, 0, 1)); return ndi.map_coordinates(n, [T / 2 + np.sin(TH) * q, T / 2 + np.cos(TH) * q], order=1, mode='nearest')
def strokes(lines):
    """Draw (x0,y0,x1,y1,w) in -1..1 at double size."""
    im = Image.new('L', (T * S * 2, T * S * 2)); d = ImageDraw.Draw(im); k = T * S
    for x0, y0, x1, y1, w in lines: W = max(1, int(round(w * k))); d.line([(x0 + 1) * k, (y0 + 1) * k, (x1 + 1) * k, (y1 + 1) * k], fill=255, width=W); d.ellipse([(x1 + 1) * k - W / 2, (y1 + 1) * k - W / 2, (x1 + 1) * k + W / 2, (y1 + 1) * k + W / 2], fill=255)
    return np.asarray(im.resize((T, T), Image.BOX), np.float32) / 255
def grow(rng, x, y, a, w, step, n, wob, br, out, spread=0.7, bend=0.0, taper=1.0, lim=0.93):
    """A wandering line that splits."""
    for i in range(n):
        u = 1 - i / n; a += rng.normal() * wob + bend; x1, y1 = x + np.cos(a) * step, y + np.sin(a) * step
        if np.hypot(x1, y1) > lim: return
        out.append((x, y, x1, y1, w * (u if taper else 1) ** 0.8)); x, y = x1, y1
        if rng.random() < br and w * u > 0.0016: grow(rng, x, y, a + rng.choice([-1, 1]) * spread * (0.6 + 0.7 * rng.random()), w * u * 0.6, step * 0.9, int((n - i) * 0.65), wob * 1.1, br * 0.8, out, spread, bend, taper, lim)
def pack(h, mask, heat, k): gy, gx = np.gradient(ndi.gaussian_filter(h, 0.8)); n = np.stack([-gx * k, -gy * k], -1); l = np.sqrt(1 + (n ** 2).sum(-1, keepdims=True)); n /= l; return np.concatenate([n * 0.5 + 0.5, np.clip(mask, 0, 1)[..., None], np.clip(heat, 0, 1)[..., None]], -1)
t = []
# 0 crack: a struck point, plates that have sunk a little between radial breaks and a few rings
r = np.random.default_rng(4); L = []
for i in range(9): a = i / 9 * 6.283 + r.normal() * 0.22; grow(r, 0.02 * np.cos(a), 0.02 * np.sin(a), a, 0.020 * r.uniform(0.6, 1.2), 0.042, int(r.uniform(12, 24)), 0.23, 0.17, L, 0.75)
for q in (0.16, 0.33, 0.5):
    a = r.random() * 6.28; 
    for _ in range(4): a += r.uniform(0.7, 1.5); m = int(r.uniform(5, 10) * q * 3 + 2); grow(r, q * np.cos(a), q * np.sin(a), a + 1.57, 0.009, 0.05, m, 0.18, 0.05, L, bend=0.05 / q)
c = strokes(L); wide = ndi.gaussian_filter(c, 5); crush = sm(0.22, 0.0, R + 0.10 * (noise(r, 9) - 0.5)); lab, _ = ndi.label(c < 0.3); tilt = r.random(lab.max() + 1)[lab]; fall = sm(0.95, 0.35, R)
m = np.clip(c * 1.35 + 0.42 * crush * noise(r, 26) + 0.10 * wide, 0, 1) * sm(0.97, 0.8, R); t.append(pack(-c * 3.0 - crush * noise(r, 30) * 2 + tilt * 1.3 * fall * (1 - c), m, c * sm(0.6, 0.0, R), 0.9))
# 1 scorch: soot, thickest in the middle, streaked outwards, flaked where it burnt clean
r = np.random.default_rng(9); str_ = noise(r, 7); ang = rays(r, 16, 0.10); e = R * (1.02 + 0.5 * (ang - 0.5)) + 0.35 * (str_ - 0.5); m = sm(0.86, 0.12, e) ** 1.25; clean = sm(0.30, 0.06, R + 0.2 * (noise(r, 11) - 0.5)) * 0.45; g = noise(r, 40, 3); m = m * (1 - clean) * (0.78 + 0.44 * g); t.append(pack(g * m, m, sm(0.45, 0.05, e + 0.25 * (g - 0.5)) * sm(0.45, 0.7, noise(r, 18)), 1.0))
# 2 lightning figure
r = np.random.default_rng(21); L = []
for i in range(7): a = i / 7 * 6.283 + r.normal() * 0.3; grow(r, 0, 0, a, 0.016 * r.uniform(0.7, 1.15), 0.026, int(r.uniform(22, 36)), 0.20, 0.27, L, 0.62)
c = strokes(L); b = ndi.gaussian_filter(c, 2.2); hb = ndi.gaussian_filter(c, 9); m = np.clip(c + 0.55 * b + 0.5 * hb + 0.7 * sm(0.16, 0.02, R), 0, 1) * sm(0.97, 0.75, R); t.append(pack(-c * 1.5, m, np.clip(c * 1.2 + 0.25 * b, 0, 1) * sm(0.9, 0.1, R), 1.0))
# 3 spit: a wet slap of mud with fingers and thrown drops
r = np.random.default_rng(33); lobes = sum(r.uniform(0.02, 0.09) * np.cos(k * TH + r.random() * 6.28) for k in (3, 5, 7, 11, 17)); d = 0.44 + lobes - R
for i in range(70): a = r.random() * 6.283; q = 0.46 + 0.46 * r.random() ** 1.3; s = r.uniform(0.008, 0.045) * (1.25 - q); x, y = np.cos(a) * q, np.sin(a) * q; u = (xx - x) * np.cos(a) + (yy - y) * np.sin(a); v = -(xx - x) * np.sin(a) + (yy - y) * np.cos(a); d = np.maximum(d, s * 1.0 - np.hypot(u / 1.9, v))
h = np.sqrt(np.clip(d, 0, 0.16)) * 6 + 0.5 * noise(r, 12) * (d > 0); m = sm(-0.004, 0.02, d); t.append(pack(ndi.gaussian_filter(h, 2), m, m, 5.0))
# 4 wet: a soaked patch with outlying spots
r = np.random.default_rng(41); d = 0.50 + 0.45 * (noise(r, 4, 6) - 0.5) + sum(r.uniform(0.01, 0.05) * np.cos(k * TH + r.random() * 6.28) for k in (4, 7, 9, 13)) - R
for i in range(90): a = r.random() * 6.283; q = 0.5 + 0.45 * r.random(); s = r.uniform(0.006, 0.03); d = np.maximum(d, s - np.hypot(xx - np.cos(a) * q, yy - np.sin(a) * q))
m = sm(-0.012, 0.035, d); t.append(pack(noise(r, 16) * m, m * (0.82 + 0.18 * sm(0.1, 0.0, d)), m, 0.6))
# 5 dust: a ring of fine dust laid down around a blow, swept clean inside, with radial streaks
r = np.random.default_rng(52); ang = rays(r, 26, 0.06); e = R + 0.20 * (ang - 0.5) + 0.12 * (noise(r, 6) - 0.5); m = sm(0.28, 0.52, e) * sm(0.96, 0.58, e) * (0.45 + 0.9 * ang) * (0.7 + 0.6 * noise(r, 30)); t.append(pack(m * 2 + ang, m, m, 1.6))
# 6 slag: a cooling crust, plates with hot seams
r = np.random.default_rng(61); P = r.uniform(-1, 1, (90, 2)); wx, wy = xx + 0.10 * (noise(r, 7) - 0.5), yy + 0.10 * (noise(r, 7) - 0.5); dd = np.sort(np.stack([np.hypot(wx - p[0], wy - p[1]) for p in P], -1), -1)[..., :2]; seam = sm(0.035, 0.0, dd[..., 1] - dd[..., 0]); d = 0.66 + 0.35 * (noise(r, 4) - 0.5) + 0.05 * np.cos(5 * TH + 1) - R; m = sm(0, 0.02, d); t.append(pack((np.sqrt(np.clip(d, 0, 0.1)) * 8 - seam * 1.6 + noise(r, 30) * 0.9) * m, m, np.clip(seam + 0.35 * sm(0.5, 0.0, R) + 0.25 * sm(0.05, 0.0, d), 0, 1) * m, 1.8))
# 7 salt: crystals pushed up in a crust
r = np.random.default_rng(71); P = r.normal(0, 0.42, (420, 2)); D = np.stack([np.maximum(np.abs((xx - p[0]) * np.cos(a) + (yy - p[1]) * np.sin(a)), np.abs(-(xx - p[0]) * np.sin(a) + (yy - p[1]) * np.cos(a))) / s for p, a, s in zip(P, r.random(420) * 3, r.uniform(0.008, 0.05, 420))], -1).min(-1); cr = np.clip(1.2 - D, 0, 1); m = np.clip(cr * 1.6 + 0.55 * sm(0.75, 0.2, R + 0.35 * (noise(r, 9) - 0.5)) * noise(r, 40), 0, 1) * sm(0.96, 0.8, R); t.append(pack(cr * 3.5 + noise(r, 50) * 0.6, m, cr, 1.3))
a = np.concatenate([np.concatenate(t[:4], 1), np.concatenate(t[4:], 1)], 0); im = (np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8); Image.fromarray(im, 'RGBA').save(os.path.join(OUT, 'fx_decals.png')); Image.fromarray(np.concatenate([im[..., 2], im[..., 3], im[..., 0]], 0)).resize((1024, 768)).save(os.path.join(OUT, 'preview_decals.png'))
