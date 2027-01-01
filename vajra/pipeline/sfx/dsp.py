"""Signal tools for the sound recipes. 44.1 kHz float64, mono arrays of shape (n,), stereo (2, n)."""
import ctypes, glob, json, os, subprocess, tempfile, zlib, numpy as np, soundfile as sf
from scipy import signal as ss, fft
SR = 44100; HERE = os.path.dirname(os.path.abspath(__file__)); SCR = os.environ.get('VAJRA_SFX_TMP', '/tmp/claude-0/s/735038816255/scratchpad/sfx-audio')
SRC = os.environ.get('VAJRA_SFX_SRC', SCR + '/src' if os.path.isdir(SCR + '/src') else HERE + '/.src'); LIB = os.environ.get('VAJRA_SAMPLES', '/tmp/claude-0/s/735038816255/scratchpad/music/dl')
def _build():
    so = os.path.join(tempfile.gettempdir() if not os.path.isdir(SCR) else SCR, 'vajra_tv_%08x.so' % zlib.crc32(open(HERE + '/tv.c', 'rb').read()))
    if not os.path.exists(so): subprocess.check_call(['gcc', '-O3', '-march=native', '-ffast-math', '-shared', '-fPIC', '-o', so + '.%d' % os.getpid(), HERE + '/tv.c', '-lm']); os.replace(so + '.%d' % os.getpid(), so)
    return ctypes.CDLL(so)
C = _build(); _p = lambda a: a.ctypes.data_as(ctypes.POINTER(ctypes.c_double)); _d = ctypes.c_double
arr = lambda v, n: np.ascontiguousarray(np.broadcast_to(np.asarray(v, float), (n,)) if np.ndim(v) == 0 or len(v) == n else np.interp(np.linspace(0, 1, n), np.linspace(0, 1, len(v)), v)).copy()

rng = np.random.default_rng(1)
def seed(s): rng.bit_generator.state = np.random.default_rng(zlib.crc32(str(s).encode())).bit_generator.state; return rng      # in place: every module holds the same generator
def R(): return rng
def u(a, b): return float(rng.uniform(a, b))
def lu(a, b): return float(np.exp(rng.uniform(np.log(a), np.log(b))))
N = lambda s: max(1, int(round(s * SR)))
T = lambda n: np.arange(n) / SR
db = lambda d: 10 ** (d / 20)
zeros = lambda s: np.zeros(N(s))

# ---- sources
def white(n): return rng.standard_normal(n) * .35
def noise(n, slope=-3., lo=20):
    """noise with a spectral slope in dB per octave: 0 white, -3 pink, -6 brown"""
    m = fft.next_fast_len(n); X = np.fft.rfft(rng.standard_normal(m)); f = np.fft.rfftfreq(m, 1 / SR); g = np.ones_like(f); k = f > 0; g[k] = np.maximum(f[k], lo) ** (slope / 6.0206); g[0] = 0; y = np.fft.irfft(X * g, m)[:n]; return y / (np.std(y) + 1e-12) * .25
def lfn(n, hz, sm=3):
    """slow random curve around 0, about -1..1, moving hz times a second"""
    k = max(4, int(n / SR * hz) + 4); p = rng.standard_normal(k); x = np.linspace(0, k - 1.001, n); i = x.astype(int); f = x - i; f = f * f * (3 - 2 * f); return np.clip((p[i] * (1 - f) + p[np.minimum(i + 1, k - 1)] * f) * .6, -1.3, 1.3)
def osc(f, kind='sine', ph=0.):
    p = np.cumsum(f) / SR + ph; fr = p % 1
    if kind == 'sine': return np.sin(2 * np.pi * p)
    dt = np.clip(np.asarray(f) / SR, 1e-9, .5); s = 2 * fr - 1; a = fr < dt; s = s - np.where(a, 2 * fr / dt - (fr / dt) ** 2 - 1, 0); b = fr > 1 - dt; z = (fr - 1) / dt; return s - np.where(b, z * z + 2 * z + 1, 0) # polyblep saw
def glottis(f, open_=.6, jitter=.01, shimmer=.06, rough=0., tilt=1.):
    """a throat: pulse train with jitter, shimmer and alternate-cycle roughness (subharmonics)"""
    n = len(f); f = f * (1 + jitter * lfn(n, 60) + jitter * .7 * lfn(n, 9)); p = np.cumsum(f) / SR; cyc = p.astype(int); fr = p - cyc; m = cyc[-1] + 2; amp = 1 + shimmer * rng.standard_normal(m); amp *= 1 - rough * ((np.arange(m) % 2) * .6 + (np.arange(m) % 3 == 0) * .35) * rng.uniform(.5, 1, m); op = open_ * (1 + .12 * rng.standard_normal(m) * rough)
    o = np.clip(op[cyc], .1, .95); x = fr / o; g = np.where(x < 1, x * x * (1 - x) * 6.75, 0); y = np.diff(g * amp[cyc], prepend=0) * (SR / np.maximum(f, 20)) * .12; return y if tilt == 1 else lp(y, tilt)
def sub(dur, f0, f1, t60=.5, curve=.06):
    """a pitch-dropping sine, the weight under an impact"""
    n = N(dur); t = T(n); return np.sin(2 * np.pi * np.cumsum(f1 + (f0 - f1) * np.exp(-t / curve)) / SR) * np.exp(-6.9 * t / t60) * np.minimum(1, t / .0015)

# ---- envelopes
def env(n, pts, exp=False):
    """pts [(t01 or seconds as ('s', x)), value]..."""
    t = [p[0] * n for p in pts]; v = np.array([max(p[1], 1e-5) if exp else p[1] for p in pts], float); y = np.interp(np.arange(n), t, np.log(v) if exp else v); return np.exp(y) if exp else y
def dec(n, t60, att=.0005): t = T(n); return np.exp(-6.9078 * t / t60) * np.minimum(1, t / max(att, 1e-6))
def bump(n, peak=.5, up=2., down=2.): x = np.linspace(0, 1, n); return np.where(x < peak, (x / peak) ** up, ((1 - x) / (1 - peak)) ** down)
def smoothstep(x): x = np.clip(x, 0, 1); return x * x * (3 - 2 * x)

# ---- filters
def _sos(x, kind, f, o): return ss.sosfilt(ss.butter(o, np.clip(np.asarray(f, float), 8, SR * .49), kind, fs=SR, output='sos'), x)
def lp(x, f, o=2): return _sos(x, 'low', f, o)
def hp(x, f, o=2): return _sos(x, 'high', f, o)
def bp(x, a, b, o=2): return _sos(_sos(x, 'high', a, o), 'low', b, o)
def svf(x, f, q=.7, mode='band'):
    n = len(x); x = np.ascontiguousarray(x, float); y = np.zeros(n); C.svf(_p(x), _p(arr(f, n)), _p(arr(q, n)), _p(y), n, _d(SR), {'low': 0, 'band': 1, 'high': 2, 'notch': 3}[mode]); return y
def shelf(x, f, g, hi=False):
    A = db(g / 2); w = 2 * np.pi * f / SR; c, al = np.cos(w), np.sin(w) / 2 * np.sqrt(2); s = -1 if hi else 1; r = 2 * np.sqrt(A) * al
    b = [A * ((A + 1) - s * (A - 1) * c + r), s * 2 * A * ((A - 1) - s * (A + 1) * c), A * ((A + 1) - s * (A - 1) * c - r)]; a = [(A + 1) + s * (A - 1) * c + r, -s * 2 * ((A - 1) + s * (A + 1) * c), (A + 1) + s * (A - 1) * c - r]; return ss.lfilter(np.array(b) / a[0], np.array(a) / a[0], x)
def peak(x, f, g, q=1.): A = db(g / 2); w = 2 * np.pi * f / SR; al = np.sin(w) / 2 / q; a0 = 1 + al / A; return ss.lfilter(np.array([1 + al * A, -2 * np.cos(w), 1 - al * A]) / a0, np.array([1, -2 * np.cos(w) / a0, (1 - al / A) / a0]), x)
def modes(x, f, t, a): f, t, a = (np.ascontiguousarray(np.broadcast_to(np.asarray(v, float), (len(f),))).copy() for v in (f, t, a)); x = np.ascontiguousarray(x, float); y = np.zeros(len(x)); C.modes(_p(x), _p(y), len(x), _p(f), _p(t), _p(a), len(f), _d(SR)); return y
def string(x, f, damp=.996, bright=.6): x = np.ascontiguousarray(x, float); y = np.zeros(len(x)); C.string_(_p(x), _p(y), len(x), _d(f), _d(damp), _d(bright), _d(SR)); return y
def follow(x, up=.002, down=.05): x = np.ascontiguousarray(x, float); y = np.zeros(len(x)); C.follow(_p(x), _p(y), len(x), _d(1 - np.exp(-1 / (up * SR))), _d(1 - np.exp(-1 / (down * SR)))); return y
def formants(x, tracks, q=8.):
    """tracks: [(freq curve, gain, q?)...] parallel resonances over a source, i.e. a mouth"""
    return sum(svf(x, tr[0], tr[2] if len(tr) > 2 else q) * tr[1] for tr in tracks)
def drive(x, k=2., bias=0.): return (np.tanh(k * x + bias) - np.tanh(bias)) / np.tanh(k)
def comp(x, thr=-18., ratio=3., up=.003, down=.12): e = 20 * np.log10(follow(x, up, down) + 1e-6); return x * db(-np.maximum(0, e - thr) * (1 - 1 / ratio))

# ---- time
def speed(x, r):
    """varispeed: r scalar or curve (>1 is higher and shorter)"""
    if np.ndim(r) == 0:
        if r < 1: return np.interp(np.arange(0, len(x) - 1, r), np.arange(len(x)), x) if r > .93 else _rs(x, r)
        return _rs(x, r)
    p = np.cumsum(r); p = p[p < len(x) - 1]; return np.interp(p, np.arange(len(x)), x)
def _rs(x, r):
    from fractions import Fraction; f = Fraction(1 / r).limit_denominator(64); return ss.resample_poly(x, f.numerator, f.denominator)
def stretch(x, k, win=.06, tr=True):
    """overlap-add time stretch with waveform alignment (WSOLA); k>1 is longer"""
    w = N(win) // 2 * 2; h = w // 2; s = w // 4; W = np.hanning(w + 1)[:w]; n = int(len(x) * k); y = np.zeros(n + 2 * w); q = np.pad(x, (w, 2 * w)); prev = None
    for i in range(0, n, h):
        a = int(i / k) + w
        if prev is not None:
            ref = q[prev + h:prev + h + h]; lo = max(0, a - s); seg = q[lo:a + s + h]; 
            if len(seg) > h and len(ref) == h: c = ss.fftconvolve(seg, ref[::-1], 'valid'); e = np.sqrt(ss.fftconvolve(seg ** 2, np.ones(h), 'valid').clip(1e-9)); a = lo + int(np.argmax(c / e))
        g = q[a:a + w]; y[i:i + len(g)] += g * W[:len(g)]; prev = a
    return y[:n]
def pitch(x, semi, win=.05): r = 2 ** (semi / 12); return speed(stretch(x, r, win), r)
def rev(x): return x[::-1]
def fade(x, a=.002, b=.02):
    x = np.array(x, float); n = x.shape[-1]; i, j = min(N(a), n // 2), min(N(b), n // 2)
    if i > 1: x[..., :i] *= .5 - .5 * np.cos(np.pi * np.arange(i) / i)
    if j > 1: x[..., -j:] *= .5 + .5 * np.cos(np.pi * np.arange(j) / j)
    return x
def at(y, x, t, g=1.):
    """add x into y at t seconds, growing y when needed"""
    i = int(t * SR); m = i + x.shape[-1]
    if m > y.shape[-1]: y = np.pad(y, [(0, 0)] * (y.ndim - 1) + [(0, m - y.shape[-1])])
    y[..., i:m] += x * g; return y
def mix(*parts):
    """mix((x, gain, at)...)"""
    y = np.zeros(1)
    for p in parts: p = p if isinstance(p, tuple) else (p,); y = at(y, np.asarray(p[0], float), p[2] if len(p) > 2 else 0, p[1] if len(p) > 1 else 1)
    return y
def grains(dur, rate, fn):
    """scatter short events: rate(t01) per second, fn(t01) -> array"""
    y = zeros(dur); t = 0.
    while True:
        r = max(.1, rate(min(1, t / dur)) if callable(rate) else rate); t += float(rng.exponential(1 / r))
        if t >= dur: return y
        y = at(y, fn(t / dur), t)

# ---- recordings
_cache = {}
def rec(i, a=0., b=None, ch=None):
    """seconds a..b of a source: freesound id, or a path under the VCSL / Sonic Pi folder. Mono unless ch='st'"""
    k = str(i)
    if k not in _cache:
        f = f'{SRC}/{k}.mp3' if k.isdigit() else (k if k[0] == '/' else f'{LIB}/{k}'); c = f'{SCR}/wav/{k.replace("/", "_")}.npy'
        if k[0] == '/': x, sr = sf.read(f, always_2d=True, dtype='float32'); return x.T[:, int(a * SR): None if b is None else int(b * SR)].astype(float) if ch == 'st' else x.T.astype(float).mean(0)     # a rendered take: never cached
        if os.path.exists(c): x = np.load(c, mmap_mode='r')
        else:
            if f.endswith('.mp3'): x = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'quiet', '-i', f, '-t', '300', '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True).stdout, 'f4').reshape(-1, 2).T; sr = SR
            else: x, sr = sf.read(f, always_2d=True, dtype='float32'); x = x.T
            if sr != SR: g = np.gcd(sr, SR); x = ss.resample_poly(x, SR // g, sr // g, axis=-1).astype('f4')
            os.makedirs(SCR + '/wav', exist_ok=True); np.save(c + '.%d.npy' % os.getpid(), x[:2]); os.replace(c + '.%d.npy' % os.getpid(), c); x = np.load(c, mmap_mode='r')
        _cache[k] = x
    x = _cache[k][:, int(a * SR): None if b is None else int(b * SR)].astype(float); x = x - x.mean(-1, keepdims=True); return (x if x.shape[0] == 2 else np.repeat(x, 2, 0)) if ch == 'st' else x.mean(0)
def onsets(x, thr=.25, gap=.12, hp_=150):
    """times of hits in a take, strongest first is not sorted: in order, with their level"""
    e = follow(hp(x, hp_) if hp_ else x, .0015, .03); d = e[::64]; ref = np.percentile(d, 99.5); out = []; last = -9.; lo = True
    for i, v in enumerate(d):
        t = i * 64 / SR
        if v > thr * ref and lo and t - last > gap: j = int(t * SR); out.append((max(0, t - .002), float(np.abs(x[j:j + N(.12)]).max()))); last = t; lo = False
        if v < thr * ref * .6: lo = True
    return out
def cut(x, t, dur, pre=.001, out=.05): a = max(0, int((t - pre) * SR)); return fade(x[a:a + N(dur)], min(pre, .001), min(out, dur * .5))
def trim(x, thr=-46., pre=.001, tail=-62.):
    """start at the first audible sample, end when it has died away"""
    m = np.abs(x) if x.ndim == 1 else np.abs(x).max(0); p = m.max() + 1e-12; i = np.argmax(m > p * db(thr)); e = follow(m, .001, .04); j = len(m) - np.argmax(e[::-1] > p * db(tail)); return x[..., max(0, i - N(pre)):j]
def tidy(x, lo=25): return hp(x, lo, 2) if x.ndim == 1 else np.stack([hp(c, lo, 2) for c in x])
def denoise(x, floor_s=None, k=1.6, win=1024, minG=.08):
    """spectral gate against a steady noise floor, measured on the quietest tenth (or on floor_s)"""
    f, t, X = ss.stft(x, SR, nperseg=win, noverlap=win * 3 // 4); A = np.abs(X)
    if floor_s is not None: _, _, F = ss.stft(floor_s, SR, nperseg=win, noverlap=win * 3 // 4); n = np.abs(F).mean(1, keepdims=True)
    else: n = np.percentile(A, 12, axis=1, keepdims=True) * 1.3
    G = np.clip((A - k * n) / (A + 1e-9), minG, 1); G = ss.convolve2d(G, np.ones((3, 3)) / 9, 'same', 'symm'); return ss.istft(X * G, SR, nperseg=win, noverlap=win * 3 // 4)[1][:len(x)]
def loop(x, L, xf=1.):
    """a seamless loop of L seconds: the end is cross-faded into what came before the start. x needs L + xf seconds"""
    n, k = N(L), N(xf); x = np.atleast_2d(x); assert x.shape[1] >= n + k, (x.shape[1] / SR, L, xf); y = x[:, k:n + k].copy(); w = np.sin(np.linspace(0, np.pi / 2, k)) ; y[:, n - k:] = y[:, n - k:] * np.sqrt(1 - w * w) + x[:, :k] * w; return y if y.shape[0] > 1 else y[0]

# ---- measures
def kweight(x):
    f0, G, Q = 1681.974450955533, 3.999843853973347, .7071752369554196; K = np.tan(np.pi * f0 / SR); Vh = 10 ** (G / 20); Vb = Vh ** .4996667741545416; a0 = 1 + K / Q + K * K
    x = ss.lfilter([(Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0], [1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0], x); f0, Q = 38.13547087602444, .5003270373238773; K = np.tan(np.pi * f0 / SR); a0 = 1 + K / Q + K * K
    return ss.lfilter([1, -2, 1], [1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0], x)
def loud(x, win=.4):
    """loudest window in LUFS (momentary maximum); short sounds are measured over their own length, at least 60 ms"""
    c = [x] if x.ndim == 1 else list(x); z = sum(kweight(v) ** 2 for v in c); w = max(N(.06), min(N(win), len(z))); z = np.pad(z, (0, max(0, w - len(z)))); s = np.cumsum(np.concatenate([[0], z])); return -.691 + 10 * np.log10(((s[w:] - s[:-w]) / w).max() + 1e-12)
def limiter(x, top_, look=.0012, rel=.045):
    """look-ahead peak limiter: gain is down before the peak arrives and comes back smoothly"""
    from scipy.ndimage import minimum_filter1d; m = np.abs(x) if x.ndim == 1 else np.abs(x).max(0); k = N(look); g = np.minimum(1, top_ / (m + 1e-12)); g = minimum_filter1d(g, 2 * k + 1); r = 1 - follow(1 - g, .00001, rel); w = np.hanning(k + 2)[1:-1]; g = np.minimum(np.convolve(np.pad(np.minimum(g, r), k, 'edge'), w / w.sum(), 'same')[k:-k], 1); y = x * g; return y * min(1, top_ / (np.abs(y).max() + 1e-12))
def level(x, lufs=-16., pk=-1.5, most=8.):
    """gain to a loudness; peaks in the way are limited by up to `most` dB"""
    for _ in range(4):
        x = x * db(lufs - loud(x)); p = np.abs(x).max()
        if p <= db(pk): return x
        x = limiter(x * min(1, db(pk + most) / p), db(pk)); 
    return x
def limit(x, k=.9): m = np.abs(x).max(); return x if m <= k else k * np.tanh(x / k)
