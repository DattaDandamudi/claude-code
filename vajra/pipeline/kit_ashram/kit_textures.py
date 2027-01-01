"""Small embedded textures for things the shared library has no material for: rope lay, bamboo, blackbuck skin, palm-leaf folios, split cane.
python3 kit_textures.py outdir      All generated here, no third-party images."""
import sys, os, numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from scipy import ndimage as nd
O = sys.argv[1]; os.makedirs(O, exist_ok=True)
R = np.random.default_rng(3)


def tn(h, w, sy, sx, seed=0, oct=4):
    """tileable noise by spectral-free wrap filtering"""
    g = np.random.default_rng(seed); o = np.zeros((h, w)); a = 1
    for k in range(oct):
        n = nd.gaussian_filter(g.normal(size=(h, w)), (sy / 2 ** k, sx / 2 ** k), mode='wrap'); o += a * n / n.std(); a *= 0.55
    o -= o.mean(); return o / o.std()


def nrm(hgt, k):
    gy, gx = (np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)) * 0.5, (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) * 0.5
    n = np.stack([-gx * k, gy * k, np.ones_like(hgt)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n * 0.5 + 0.5


def save(name, a, q=86):
    Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(f'{O}/{name}.webp', quality=q, method=6)


def mix(a, b, t):
    t = np.clip(t, 0, 1)[..., None]; return np.asarray(a) / 255 * (1 - t) + np.asarray(b) / 255 * t


# rope: three strands, one full lay per tile. u round, v along one pitch
h, w = 256, 192
v, u = np.mgrid[0:h, 0:w]; u = u / w; v = v / h
ph = (u + v) * 3; f = ph - np.floor(ph)
hg = np.sqrt(np.clip(1 - (2 * f - 1) ** 2, 0, 1))
fib = np.sin((u * 3 - v * 2.0) * 2 * np.pi * 9 + tn(h, w, 6, 6, 1)) * 0.5 + 0.5
hg2 = hg + 0.10 * fib + 0.05 * tn(h, w, 1.2, 1.2, 2)
c = mix((66, 48, 30), (168, 136, 92), hg * 0.8 + 0.25 * fib + 0.10 * tn(h, w, 3, 3, 4) - 0.1)
save('rope_col', c); save('rope_nrm', nrm(hg2, 16))

# bamboo: v up one internode per tile, node ring at v=0 edge, fibres
h, w = 512, 256
v, u = np.mgrid[0:h, 0:w]; u = u / w; v = v / h
d = np.minimum(v, 1 - v)
fi = tn(h, w, 60, 1.0, 5); big = tn(h, w, 40, 30, 6); sp = tn(h, w, 3, 2, 7)
c = mix((176, 148, 92), (132, 112, 66), 0.5 + 0.28 * fi + 0.2 * big)
c = c * (1 - 0.5 * np.exp(-(d / 0.012) ** 2))[..., None]
c = c * (1 - 0.22 * np.exp(-((d - 0.03) / 0.02) ** 2))[..., None] + (np.array((206, 190, 150)) / 255 * 0.35)[None, None] * np.exp(-((d - 0.022) / 0.008) ** 2)[..., None]
c = c * (1 - 0.45 * np.clip(sp - 1.6, 0, 1))[..., None] * (0.9 + 0.1 * tn(h, w, 20, 3, 8).clip(-1, 1))[..., None]
# weathered grey cracks along the fibre
cr = np.clip(tn(h, w, 50, 0.8, 9) - 1.9, 0, 1); c = c * (1 - 0.8 * cr)[..., None]
save('bamboo_col', c); save('bamboo_nrm', nrm(0.6 * np.exp(-((d - 0.02) / 0.012) ** 2) * 3 - 1.2 * np.exp(-(d / 0.007) ** 2) + 0.06 * fi - 0.5 * cr, 2.2))

# blackbuck skin, seen flat: dark brown-black back, tan flanks, white belly edge and eye of the neck. v from tail (0) to neck (1)
h, w = 512, 512
v, u = np.mgrid[0:h, 0:w]; x = u / w * 2 - 1; y = 1 - v / h
n = tn(h, w, 26, 26, 11) * 0.05; k = np.abs(x) + n
hair = tn(h, w, 4.5, 0.7, 12); hair2 = tn(h, w, 9, 0.9, 13)
dark = np.array((44, 31, 24)) / 255; tan = np.array((126, 88, 54)) / 255; wht = np.array((206, 192, 166)) / 255
t1 = np.clip((k - 0.42) / 0.10 + 0.25 * hair2, 0, 1)[..., None]; t2 = np.clip((k - 0.70) / 0.06 + 0.35 * hair2, 0, 1)[..., None]
c = dark * (1 - t1) + tan * t1; c = c * (1 - t2) + wht * t2
c = c * (1 + 0.17 * hair)[..., None]
c = c * (1 - 0.35 * np.exp(-(x / 0.03) ** 2))[..., None]
c = c * 0.86 + np.array((150, 122, 90)) / 255 * 0.14
save('deerskin_col', c); save('deerskin_nrm', nrm(hair * 0.5 + 0.3 * hair2, 0.5))

# palm-leaf folio, 8:1. Fine incised lines of the hymn this game grows from (RV 1.32.1), worn by handling; two string holes
h, w = 192, 1024
im = Image.new('L', (w * 2, h * 2), 0); dr = ImageDraw.Draw(im)
lines = ['इन्द्रस्य नु वीर्याणि प्र वोचं यानि चकार प्रथमानि वज्री । अहन्नहिमन्वपस्ततर्द प्र वक्षणा अभिनत्पर्वतानाम् ॥', 'अहन्नहिं पर्वते शिश्रियाणं त्वष्टास्मै वज्रं स्वर्यं ततक्ष । वाश्रा इव धेनवः स्यन्दमाना अञ्जः समुद्रमव जग्मुरापः ॥',
         'वृषायमाणोऽवृणीत सोमं त्रिकद्रुकेष्वपिबत्सुतस्य । आ सायकं मघवादत्त वज्रमहन्नेनं प्रथमजामहीनाम् ॥', 'यदिन्द्राहन्प्रथमजामहीनामान्मायिनाममिनाः प्रोत मायाः । आत्सूर्यं जनयन्द्यामुषासं तादीत्ना शत्रुं न किला विवित्से ॥']
font = None
from glob import glob
for f in glob(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../assets/fonts/*evanagari*')) + glob('/usr/share/fonts/**/*evanagari*', recursive=True) + glob('/usr/share/fonts/**/FreeSerif.ttf', recursive=True) + glob('/usr/share/fonts/**/Lohit-Dev*', recursive=True):
    try:
        from PIL import features
        if features.check('raqm') and f.lower().endswith(('.ttf', '.otf')):
            font = f; break
    except Exception:
        pass
print('folio font', font)
for i, l in enumerate(lines):
    y0 = 42 + i * 78
    if font:
        s = 46
        ft = ImageFont.truetype(font, s, layout_engine=ImageFont.Layout.RAQM); wd = dr.textlength(l, font=ft, language='sa'); ft = ImageFont.truetype(font, int(s * (w * 2 - 170) / wd), layout_engine=ImageFont.Layout.RAQM)
        dr.text((85, y0), l, font=ft, fill=255, language='sa')
    else:                                   # no shaping available: ruled lines with letter-sized ticks, never fake text
        dr.line((85, y0 + 14, w * 2 - 85, y0 + 14), fill=255, width=4)
        xx = 95
        while xx < w * 2 - 100:
            hh = R.integers(18, 34); dr.line((xx, y0 + 14, xx + R.integers(-3, 4), y0 + 14 + hh), fill=230, width=3)
            if R.random() < 0.7:
                dr.arc((xx - 16, y0 + 18, xx, y0 + 18 + hh * 0.7), 60, 330, fill=230, width=3)
            xx += R.integers(16, 27)
ink = np.asarray(im.resize((w, h), Image.LANCZOS)) / 255
v, u = np.mgrid[0:h, 0:w]; u = u / w; v = v / h
fi = tn(h, w, 0.7, 60, 21); bg = tn(h, w, 30, 60, 22)
c = mix((186, 154, 98), (146, 112, 66), 0.5 + 0.22 * fi + 0.22 * bg)
wear = np.clip(0.85 + 0.25 * tn(h, w, 14, 30, 23), 0.2, 1)
c = c * (1 - 0.82 * ink * wear)[..., None]
ed = np.minimum(np.minimum(u * w, (1 - u) * w), np.minimum(v * h, (1 - v) * h)); c = c * (0.55 + 0.45 * np.clip(ed / 9 + 0.2 * bg, 0, 1))[..., None]
for hx in (0.33, 0.67):
    dd = np.hypot((u - hx) * w, (v - 0.5) * h); c = c * np.clip((dd - 6) / 4, 0.1, 1)[..., None]
save('palmleaf_col', c, 90)

# split cane for basket strips: along v
h, w = 256, 128
fi = tn(h, w, 40, 1.2, 31)
save('cane_col', mix((172, 136, 82), (104, 74, 42), 0.45 + 0.25 * fi + 0.25 * tn(h, w, 18, 14, 32)))
print({f: os.path.getsize(f'{O}/{f}') for f in sorted(os.listdir(O))})
