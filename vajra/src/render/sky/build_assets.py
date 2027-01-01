"""Builds assets/env/{stars.bin,moon.jpg,milkyway.jpg} from public-domain sources (see docs/credits/sky.md).
   python3 build_assets.py <folder with bsc5.dat.gz lroc_color_poles_2k.tif ldem_16_uint.tif starmap_8k.jpg> <out folder>
   stars.bin   8 bytes per star, brightest first: int16 x,y,z (unit vector * 32767; x to RA 0h, y to the north pole, z to RA 18h), uint8 (V + 2) * 28, uint8 (B-V + 0.5) * 100
   moon.jpg    1024x512: left half the near side seen from Earth, north up (display gamma), right half its height map
   milkyway.jpg 1024x512 equirectangular, RA grows to the left with 0h in the middle, declination +90 at the top; stars removed; sqrt encoded"""
import sys, gzip, numpy as np
from PIL import Image
from scipy import ndimage as nd
Image.MAX_IMAGE_PIXELS = None
src, out = sys.argv[1], sys.argv[2]

# --- stars
rows = []
for l in gzip.open(f'{src}/bsc5.dat.gz', 'rt', encoding='latin1'):
    if not l[75:77].strip() or not l[102:107].strip(): continue
    ra = (int(l[75:77]) + int(l[77:79]) / 60 + float(l[79:83]) / 3600) * np.pi / 12
    de = (int(l[84:86]) + int(l[86:88]) / 60 + int(l[88:90]) / 3600) * np.pi / 180 * (-1 if l[83] == '-' else 1)
    v = float(l[102:107]); bv = float(l[109:114]) if l[109:114].strip() else 0.4
    rows.append((v, np.cos(de) * np.cos(ra), np.sin(de), -np.cos(de) * np.sin(ra), bv, int(l[0:4]), l[4:14].strip()))
rows.sort(key=lambda r: r[0])
a = np.zeros(len(rows), dtype=[('p', '<i2', 3), ('m', 'u1'), ('c', 'u1')])
for i, r in enumerate(rows): a[i] = ([round(r[1] * 32767), round(r[2] * 32767), round(r[3] * 32767)], np.clip(round((r[0] + 2) * 28), 0, 255), np.clip(round((r[4] + 0.5) * 100), 0, 255))
a.tofile(f'{out}/stars.bin'); print(len(rows), 'stars', a.nbytes, 'bytes; brightest', [(r[6], r[0]) for r in rows[:5]])

# --- moon, orthographic near side
col = np.asarray(Image.open(f'{src}/lroc_color_poles_2k.tif').convert('RGB')).astype(np.float32) / 255
hgt = np.asarray(Image.open(f'{src}/ldem_16_uint.tif')).astype(np.float32) * 0.5  # metres
S = 512; k = 0.985; y, x = np.mgrid[0:S, 0:S]; X = ((x + .5) / S * 2 - 1) / k; Y = (1 - (y + .5) / S * 2) / k; r2 = X * X + Y * Y; s = np.maximum(1, np.sqrt(r2) * 1.0005); X, Y = X / s, Y / s; Z = np.sqrt(np.maximum(0, 1 - X * X - Y * Y))
lat, lon = np.arcsin(Y), np.arctan2(X, Z)
def tap(img, blur):
    h, w = img.shape[:2]; im = nd.gaussian_filter(img, (blur, blur, 0) if img.ndim == 3 else blur, mode='wrap'); u = (lon / (2 * np.pi) + .5) * w - .5; v = (.5 - lat / np.pi) * h - .5
    ch = [nd.map_coordinates(im[..., i], [v, u], order=1, mode='grid-wrap') for i in range(im.shape[2])] if img.ndim == 3 else [nd.map_coordinates(im, [v, u], order=1, mode='grid-wrap')]
    return np.stack(ch, -1)
c = tap(col, 0.7); h = tap(hgt, 3.0)[..., 0]; lo, hi = np.percentile(h, [0.2, 99.8]); h = np.clip((h - lo) / (hi - lo), 0, 1); print('moon height range m', lo, hi)
im = np.concatenate([c, np.repeat(h[..., None], 3, -1)], 1); Image.fromarray((im * 255 + .5).astype(np.uint8)).save(f'{out}/moon.jpg', quality=90, subsampling=0)

# --- milky way: trimmed local mean, so that stars go and the glow stays
m = np.asarray(Image.open(f'{src}/starmap_8k.jpg').convert('RGB')).astype(np.float32) / 255; m = np.where(m <= 0.04045, m / 12.92, ((m + 0.055) / 1.055) ** 2.4)
H, W = m.shape[:2]; b = 8; t = m.reshape(H // b, b, W // b, b, 3).transpose(0, 2, 1, 3, 4).reshape(H // b, W // b, b * b, 3); lum = t.mean(-1); o = np.argsort(lum, -1)[..., : int(b * b * .5)]; g = np.take_along_axis(t, o[..., None], 2).mean(2)
g = nd.median_filter(g, (5, 5, 1), mode='wrap'); g = nd.gaussian_filter(g, (1.1, 1.1, 0), mode='wrap'); mx = np.percentile(g, 99.95); print('milky way peak', mx); g = np.sqrt(np.clip(g / mx, 0, 1))
Image.fromarray((g * 255 + .5).astype(np.uint8)).save(f'{out}/milkyway.jpg', quality=90, subsampling=0)
