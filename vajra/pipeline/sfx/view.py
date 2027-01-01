"""Look at sounds: spectrogram sheets.  python3 view.py out.png a.mp3 id:12345[:from:to] sfx:hit_clay_bone ..."""
import sys, numpy as np; from PIL import Image, ImageDraw; from scipy import signal as ss
from dsp import SR, rec, loud
def cmap(v): v = np.clip(v, 0, 1)[..., None]; P = np.array([[0, 0, 4], [40, 11, 84], [101, 21, 110], [159, 42, 99], [212, 72, 66], [245, 125, 21], [250, 193, 39], [252, 255, 164]], float); i = v[..., 0] * 6.999; k = i.astype(int); f = (i - k)[..., None]; return (P[k] * (1 - f) + P[np.minimum(k + 1, 7)] * f).astype('u1')
def spec(x, w=300, h=120, lo=30, hi=20000):
    """log frequency spectrogram, 80 dB range, waveform strip underneath"""
    x = np.asarray(x, float); x = x if x.ndim == 1 else x.mean(0); n = 2048 if len(x) > SR * .4 else 1024; hop = max(1, (len(x) + n) // (w * 2)); X = np.pad(x, (n // 2, n)); k = max(1, (len(X) - n) // hop); k = min(k, 60000); S = np.abs(np.fft.rfft(np.lib.stride_tricks.sliding_window_view(X, n)[::hop][:k] * np.hanning(n), axis=1)) * 4 / n
    d = 20 * np.log10(S + 1e-7); fy = np.geomspace(hi, lo, h); b = fy / SR * n; i = b.astype(int).clip(0, n // 2 - 1); f = b - i; d = d[:, i] * (1 - f) + d[:, i + 1] * f; c = np.linspace(0, len(d) - 1, w).astype(int); im = cmap((d[c].T + 85) / 80); W = np.zeros((26, w, 3), 'u1') + 12; s = len(x) / w
    for j in range(w): q = x[int(j * s):max(int(j * s) + 1, int((j + 1) * s))]; a, b_ = (12 - 12 * np.clip([q.max(), q.min()], -1, 1)).astype(int); W[a:b_ + 1, j] = (190, 200, 210)
    return np.concatenate([im, W])
def sheet(items, out, cols=4, w=300, h=120, norm=False):
    """items [(label, array)]"""
    r = -(-len(items) // cols); I = Image.new('RGB', (cols * (w + 8), r * (h + 26 + 20)), (30, 30, 34)); D = ImageDraw.Draw(I)
    for i, (l, x) in enumerate(items): x = np.asarray(x); nz = x / (np.abs(x).max() + 1e-9) * .9 if norm else x; X, Y = (i % cols) * (w + 8), (i // cols) * (h + 46); I.paste(Image.fromarray(spec(nz, w, h)), (X, Y + 16)); m = np.asarray(x); D.text((X + 2, Y + 2), f'{l[:38]}  {m.shape[-1] / SR:.2f}s pk{20 * np.log10(np.abs(m).max() + 1e-9):.0f} L{loud(m):.0f}', fill=(230, 230, 200))
    I.save(out); return out
def get(a):
    p = a.split(':'); 
    if p[0] == 'id': return a[3:], rec(p[1], float(p[2]) if len(p) > 2 else 0, float(p[3]) if len(p) > 3 else None)
    return a.rsplit('/', 1)[-1], rec(a)
if __name__ == '__main__': print(sheet([get(a) for a in sys.argv[2:]], sys.argv[1], cols=4 if len(sys.argv) > 5 else 2, w=300 if len(sys.argv) > 5 else 600, norm=True))
