"""Bake: 16-bit height to OpenGL normals (4K), AO/roughness/metal mask (2K), four stone and bronze albedos (2K), parallax height (1K). PNG to scratch, then encode.sh.
Base stone colour comes from the material library's own CC0-derived albedos (pipeline/textures, <cache>/out/*_col.png) so trim and wall match."""
from carve import *
import weather as wx, sys, time, scipy.ndimage as ni
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
OUT = f'{SCRATCH}/out'; os.makedirs(OUT, exist_ok=True)
LIB = os.environ.get('TRIM_COLBASE', os.path.dirname(SCRATCH) + '/textures/src/out')
S = lambda a, b, x: smooth(a, b, x).astype(F)
lin = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4); srgb = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.clip(c, 1e-9, None) ** (1 / 2.4) - .055)
hexl = lambda h: lin(np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255.).astype(F)
half = lambda a: a.reshape(a.shape[0] // 2, 2, a.shape[1] // 2, 2, *a.shape[2:]).mean((1, 3))
def gauss(a, s): return ni.gaussian_filter(a, s, mode=('nearest', 'wrap'), truncate=3.)
def png(name, a): Image.fromarray(np.clip(np.round(a * 255), 0, 255).astype(np.uint8)).save(f'{OUT}/{name}.png', compress_level=1)
def normals(H):
    N = np.empty((*H.shape, 3), F); lo = wx.bandG(H, 1.2, wx.BANDS); d_ = H - lo; H = lo + np.sign(d_) * np.sqrt(np.maximum(d_ * d_ - .0144, 0))  # drop grain under a tenth of a pixel: it only costs bytes, the material's detail normal adds its own
    for a, b in wx.BANDS:
        h = np.pad(H[a:b], ((1, 1), (0, 0)), 'edge'); h = np.concatenate([h[:, -1:], h, h[:, :1]], 1)
        gx = ((h[:-2, 2:] - h[:-2, :-2]) + 4 * (h[1:-1, 2:] - h[1:-1, :-2]) + (h[2:, 2:] - h[2:, :-2])) / 12.; gy = ((h[2:, :-2] - h[:-2, :-2]) + 4 * (h[2:, 1:-1] - h[:-2, 1:-1]) + (h[2:, 2:] - h[:-2, 2:])) / 12.
        s = np.sqrt(gx * gx + gy * gy); k = 1 / np.sqrt(1 + (s / 3.4) ** 2); gx *= k; gy *= k; n = 1 / np.sqrt(gx * gx + gy * gy + 1); N[a:b] = np.stack([-gx * n, gy * n, n], -1)
    return N
def main():
    t = time.time(); H = np.load(f'{SCRATCH}/sheet.npy'); I = {k: v.astype(F) for k, v in np.load(f'{SCRATCH}/info.npz').items()}; band = wx.bandmap()
    N = normals(H); png('trim_nrm', N * .5 + .5); print('normals', round(time.time() - t, 1), flush=True)
    H2 = half(H) * .5; b2 = band[::2]; A = horizon_ao(H2, 14, 18, 70, b2) ** 1.15; fine = half(horizon_ao(H, 8, 5, 9, band)); AO = np.clip(A * (.55 + .45 * fine), 0, 1); print('ao', round(time.time() - t, 1), flush=True)
    bands2 = [(a // 2, b // 2) for a, b in wx.BANDS]; bg = lambda a, s: wx.bandG(a, s, bands2); h = H2; I = {k: half(v) for k, v in I.items()}; ny = half(N[..., 1]); nz = half(N[..., 2])
    c1, c3 = bg(h, 1.5) - h, bg(h, 7) - h; cav = np.clip(S(.15, 1.6, c1) * .5 + S(.8, 7, c3) * .75 + S(.62, .22, AO) * .6, 0, 1); crest = np.clip(S(.12, .9, -c1) * .6 + S(.8, 5, -c3) * .55, 0, 1) * S(.55, .9, AO)
    nl, nm, nf = I['n_low'], I['n_mid'], I['n_fine']; n2 = half(wx.noise(31, 90, 900, 1.6)); n3 = half(wx.noise(32, 14, 120, 1.2)); st = half(wx.noise(33, 10, 200, 1.0, aniso=(.09, 1)))
    wear = crest * np.clip(.65 + .5 * nl + .2 * nm, 0, 1.2); dust = np.clip(cav * .55 + S(.12, .55, ny) * .55 * S(.35, .7, AO) + .15 * nm, 0, 1) * np.clip(.7 + .5 * n2, 0, 1.3); fresh = S(1.6, 5, I['loss']) * S(.45, .8, AO); crack = I['crack']
    n4 = half(wx.noise(36, 5, 44, 1.0)); lich = S(1.15, 1.75, n3 * .62 + nf * .20 + n2 * .72 + n4 * .42) * np.clip(.72 + .35 * n4 + .2 * nf, 0, 1.1) * S(.55, .8, AO) * S(-.6, .1, ny); lich2 = S(1.35, 1.8, half(wx.noise(34, 8, 60, 1.1)) * .8 + nf * .25 - n2 * .6) * S(.5, .8, AO); soot = np.clip(S(.5, 2.4, st * .8 + n2 * .8) * (.45 + .55 * S(.2, -.4, ny)), 0, 1)
    print('masks', round(time.time() - t, 1), flush=True)
    mix = lambda a, b, m: a + (b - a) * np.clip(m, 0, 1)[..., None]
    def base(name, tile_m, mean, lowk=.55, hik=1.0):
        im = Image.open(f'{LIB}/{name}_col.png').convert('RGB'); n = int(round(4 / tile_m)); p = 2048 // n; a = lin(np.asarray(im.resize((p, p), Image.LANCZOS), F) / 255.); lo = ni.gaussian_filter(a, (10, 10, 0), mode='wrap'); a = np.log(np.maximum(a, 1e-3)); lo = np.log(np.maximum(lo, 1e-3)); m = lo.mean((0, 1)); a = m + (lo - m) * lowk + (a - lo) * hik; return np.tile(np.exp(a), (n, n, 1)).astype(F)
    # 1. buff sandstone: brown-black film in the hollows, pale dust on ledges, tan rub on the crests
    def stone(name, tile, film, dustc, rub, freshc, lichc, k):
        c = base(name, tile, None, k.get('low', .55), k.get('hi', .9)); c *= np.exp(.10 * nl + .05 * nm + .05 * I['bed'])[..., None]
        c = mix(c, c * hexl(film) * 3.2, cav * k.get('film', .62)); c = mix(c, hexl(dustc), dust * k.get('dust', .30)); c = mix(c, c * hexl(rub) * k.get('rubk', 2.2), wear * k.get('rub', .5)); c = mix(c, hexl(freshc), fresh * k.get('fresh', .5))
        c = mix(c, hexl('#2a2420'), soot * k.get('soot', .34)); c = mix(c, hexl(lichc[0]) * np.exp(.12 * nf)[..., None], lich * .55); c = mix(c, hexl(lichc[1]) * np.exp(.12 * nf)[..., None], lich2 * .42); c = mix(c, c * .28, crack * .85); return c * (.80 + .20 * AO)[..., None]
    cols = dict(trim_sandstone_col=stone('sandstone_buff', 2, '#6d5745', '#c3a27c', '#d6bfa0', '#c39466', ('#8f8d78', '#4a4138'), {}) * np.array([1.045, .955, .965], F),
                trim_red_col=stone('sandstone_red', 2, '#6b4c40', '#b98f6e', '#d8b8a4', '#a8593c', ('#a09a86', '#3e2f29'), dict(low=.5, hi=.7, dust=.26)),
                trim_granite_col=stone('granite_dark', 2, '#5a5550', '#7d766a', '#d0ccc6', '#8d8a86', ('#8b8d7c', '#39382f'), dict(low=.5, hi=.55, dust=.36, film=.5, rub=.55, rubk=2.4, soot=.4, fresh=.4)))
    # 4. bronze: rubbed gold-brown relief, dark patina in the lee, verdigris where water sits and runs
    run = half(wx.noise(35, 6, 160, .9, aniso=(.07, 1))); verd = np.clip(S(.35, 1.0, cav * .95 + .22 * nm + .20 * n2 + .22 * run * S(.0, .5, cav + .2) + .10 * nf) + S(1.7, 2.6, run + .6 * n2 + .3 * nf) * .6, 0, 1) * S(.0, .5, 1 - wear) * S(.05, .42, AO)
    c = base('bronze_aged', 1, None, .35, .8); g = c.mean(-1, keepdims=True); c = np.where((c[..., 1:2] > c[..., 0:1] * .98), g * hexl('#74553a') / hexl('#74553a').mean(), c); c *= np.exp(.12 * nl + .06 * nm)[..., None]
    c = mix(c, c * .38, cav * .8); c = mix(c, hexl('#c79a58') * np.exp(.06 * nf)[..., None], wear * .85); c = mix(c, mix(np.broadcast_to(hexl('#44705a'), c.shape), hexl('#83a388'), S(-.6, 1.6, nm + .4 * nf)) * np.exp(.15 * nf)[..., None], verd * .74); c = mix(c, c * .3, crack * .8); cols['trim_bronze_col'] = c * (.82 + .18 * AO)[..., None]
    for k, c in cols.items(): png(k, srgb(np.clip(c, 0, 1))); print(k, (srgb(c.mean((0, 1))) * 255).round(), flush=True)
    rough = np.clip(.86 + .10 * dust + .07 * cav - .24 * wear + .05 * lich + .05 * fresh - .05 * soot + .018 * nf + .02 * nm, .3, 1); metal = np.clip(1 - .96 * verd - .55 * dust * cav - .8 * crack, 0, 1); png('trim_arm', np.stack([AO, rough, metal], -1))
    hh = half(half(H)); png('trim_height', np.repeat(np.clip(hh / 104.8576, 0, 1)[..., None], 3, -1)); np.savez_compressed(f'{SCRATCH}/height16.npz', h=np.clip(H / 104.8576 * 65535, 0, 65535).astype(np.uint16)); print('done', round(time.time() - t, 1))
if __name__ == '__main__': main()
