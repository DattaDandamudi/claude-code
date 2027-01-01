"""What turns a clean voice into a character. Everything is numpy, scipy and ffmpeg (rubberband, libmp3lame); every sound here is computed, no samples. Mono float arrays at SR."""
import subprocess, numpy as np, scipy.signal as S
SR = 32000
db = lambda d: 10 ** (d / 20)
rng = lambda s: np.random.default_rng(s)

def rubber(x, pitch=1.0, tempo=1.0, formant='shifted', sr=SR):
    """pitch and time by ffmpeg's rubberband; formant 'shifted' moves the size of the speaker with the pitch, 'preserved' does not"""
    p = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(sr), '-ac', '1', '-i', '-', '-af', f'apad=pad_dur=0.3,rubberband=pitch={pitch}:tempo={tempo}:formant={formant}:pitchq=quality:window=standard:transients=smooth', '-f', 'f32le', '-'], input=x.astype('<f4').tobytes(), capture_output=True, check=True)
    return np.frombuffer(p.stdout, '<f4').astype(np.float64)
def fit(y, n): return y[:n] if len(y) >= n else np.pad(y, (0, n - len(y)))
def band(x, lo=None, hi=None, n=2):
    sos = S.butter(n, [lo, hi], 'band', fs=SR, output='sos') if lo and hi else S.butter(n, lo or hi, 'high' if lo else 'low', fs=SR, output='sos'); return S.sosfilt(sos, x)
def peak(x, f, g, q=1.0):
    A = 10 ** (g / 40); w = 2 * np.pi * f / SR; a = np.sin(w) / (2 * q); b = [1 + a * A, -2 * np.cos(w), 1 - a * A]; c = [1 + a / A, -2 * np.cos(w), 1 - a / A]; return S.lfilter(np.array(b) / c[0], np.array(c) / c[0], x)
def shelf(x, f, g, high=False):
    lo = band(x, hi=f, n=1); return lo + (x - lo) * db(g) if high else lo * db(g) + (x - lo)
def env(x, ms=12):
    k = np.exp(-1 / (SR * ms / 1000)); return np.sqrt(np.maximum(S.filtfilt([1 - k], [1, -k], x * x), 0))
def compress(x, thr=-24, ratio=2.5, ms=25):
    e = 20 * np.log10(env(x, ms) + 1e-6); return x * db(-np.maximum(0, e - thr) * (1 - 1 / ratio))
def deess(x, thr=-26):
    s = band(x, 5200, 9500); e = 20 * np.log10(env(s, 4) + 1e-6); return x - s * (1 - db(-np.maximum(0, e - thr) * .55))
def air(x, g=-9):
    """the model stops at 12 kHz. Fold its top octave up by half so that consonants breathe"""
    t = np.arange(len(x)) / SR; h = band(x, 7000, 11500, 4); up = band(2 * h * np.cos(2 * np.pi * 4200 * t), lo=11300, n=6); return x + up * db(g)
def whisper(x, order=34, seed=1):
    """the same words without the vocal cords: noise through the moving resonances of the mouth"""
    y = np.append(x[0], x[1:] - .93 * x[:-1]); n, h = 1024, 256; w = np.hanning(n); out = np.zeros(len(x) + n); r = rng(seed)
    for i in range(0, len(y) - n, h):
        f = y[i:i + n] * w; e = np.sqrt((f * f).mean())
        if e < 1e-5: continue
        ac = S.fftconvolve(f, f[::-1])[n - 1:n + order]; ac[0] *= 1.0005
        from scipy.linalg import solve_toeplitz
        a = solve_toeplitz(ac[:-1], ac[1:]); z = S.lfilter([1], np.concatenate([[1], -a]), r.standard_normal(n)) * w; out[i:i + n] += z * e / (np.sqrt((z * z).mean()) + 1e-9)
    return band(out[:len(x)], lo=250)
def ir(t60, pre=.01, dark=3500, seed=3, size=1.0, early=8):
    """a room: a few early reflections, then a tail whose highs die first"""
    r = rng(seed); n = int(SR * (pre + t60 * 1.05)); t = np.arange(n) / SR; out = np.zeros(n)
    for f0, f1, k in ((60, 500, 1.15), (500, 2000, 1.0), (2000, 6000, .6), (6000, 12000, .35)):
        b = band(r.standard_normal(n), f0, f1); g = min(1, dark / f0) if f0 else 1; out += b * np.exp(-6.9 * np.maximum(0, t - pre) / (t60 * k)) * g
    out[:int(pre * SR)] = 0; out *= np.clip((t - pre) / (.02 * size), 0, 1); out /= np.sqrt((out ** 2).sum())
    for i in range(early): d = pre * .6 + .007 * size * (i + 1) * r.uniform(.8, 1.3); j = int(d * SR); out[j] += .28 * (.8 ** i) * r.choice([-1, 1])
    return out
def room(x, h, wet, tail):
    """wet in dB under the voice; keep `tail` seconds after the last word, faded"""
    y = S.fftconvolve(x, h); w = y * db(wet) * np.sqrt((x ** 2).mean()) / (np.sqrt((y[:len(x)] ** 2).mean()) + 1e-9); n = len(x) + int(tail * SR); out = fit(w, n); out[:len(x)] += x; f = int(tail * SR * .8); out[-f:] *= np.cos(np.linspace(0, np.pi / 2, f)) ** 1.5; return out
def modes(x, fs, q, g):
    """small resonances that ring for a moment: the inside of a bone, a sheet of bronze"""
    out = np.zeros(len(x))
    for f, a in fs: b, c = S.iirpeak(f, q, fs=SR); out += a * S.lfilter(b, c, x)
    return x + out * db(g) * np.sqrt((x ** 2).mean()) / (np.sqrt((out ** 2).mean()) + 1e-9)

def clean(x): return air(deess(compress(shelf(band(x, lo=70), 180, 1.0))), -12.5)
def arani(x, fx=None): return room(clean(peak(x, 320, -1.5)), ir(.22, .004, 5000, 5, .5), -27, .12)
def dadhichi(x, fx=None):
    """close to the ear, warm, and faintly tubular: the modes of an open bone 30 cm long"""
    y = shelf(compress(band(x, lo=60), -26, 3), 210, 3.0); y = modes(y, ((572, 1), (1144, .55), (1716, .3), (2288, .15)), 9, -13); y = deess(air(shelf(y, 6000, -2.0, True), -12))
    if fx == 'whisper': w = whisper(x, seed=4); y = .34 * y + .9 * w * np.sqrt((y ** 2).mean()) / (np.sqrt((w ** 2).mean()) + 1e-9); return room(band(y, lo=180), ir(2.0, .03, 3800, 8, 2), -15, .7)
    return room(y, ir(.3, .003, 3000, 6, .35), -24, .15)
def tvashtr(x, fx=None):
    """a chest the size of a door, in a stone hall with a fire in it"""
    y = shelf(compress(x, -25, 2.5), 160, 4.5); y = peak(y, 2700, 1.5); sub = band(rubber(x, .5, 1, 'shifted'), 35, 170); sub = fit(sub, len(y)); y = y + sub * .35; y = modes(y, ((312, .7), (831, .5), (1523, .35), (2410, .2)), 60, -22)
    return room(deess(air(y, -11)), ir(1.7, .022, 2600, 11, 1.8), -15.5, .75)
def vritra(x, fx=None):
    """A mountain, and inside it a boy. The deep voice leads; the octave under it is the coils; the small voice is always there and comes forward as he lets go (fx 'release')"""
    n = len(x); rel = fx == 'release'; main = shelf(x, 170, 3.5); sub = band(fit(rubber(x, .5, 1, 'shifted'), n), 28, 190); low = fit(rubber(x, .75, 1, 'shifted'), n); boy = fit(rubber(x, 2.05, 1, 'shifted'), n); br = whisper(x, seed=7)
    R = lambda a: a / (np.sqrt((a ** 2).mean()) + 1e-9) * np.sqrt((x ** 2).mean())
    y = main + R(low) * (.2 if rel else .5) + R(sub) * (.3 if rel else .6) + R(br) * (.3 if rel else .24) + R(boy) * (.42 if rel else .13); y = deess(compress(y, -22, 2.2))
    return room(band(y, lo=32), ir(3.4, .035, 1800, 13, 3), -13 if not rel else -15, 1.0)
def shushna(x, fx=None):
    """no water in it anywhere: half the cords, half sand. Very close, no room"""
    n = len(x); w = whisper(x, seed=9); w = w / (np.sqrt((w ** 2).mean()) + 1e-9) * np.sqrt((x ** 2).mean()); r = rng(17); g = np.ones(n); i = 0
    while i < n: k = int(SR * r.uniform(.006, .021)); g[i:i + k] = r.uniform(.25, 1.5); i += k
    g = S.filtfilt([.06], [1, -.94], g); sand = band(r.standard_normal(n) * (r.random(n) > .985), 1800, 9000) * env(x, 8) * 6
    y = .62 * x * (.45 + .55 * g) + .85 * w * g + sand; y = peak(band(y, lo=115), 1500, 2.5, .8); y = compress(peak(y, 300, -3), -24, 3); return room(deess(y, -24), ir(.16, .002, 7000, 19, .3), -26, .1)
def yantra(x, fx=None):
    """a mouth cast in bronze: a slow beating, and the partials of a bell that never quite rings"""
    t = np.arange(len(x)) / SR; rm = x * np.sin(2 * np.pi * 61 * t); y = .8 * x + .5 * rm; y = modes(y, ((196, .8), (471, 1), (784, .7), (1263, .55), (1790, .45), (2533, .3)), 34, -9); d = int(.0083 * SR); y[d:] += .35 * y[:-d]
    return room(deess(compress(band(y, lo=70), -24, 3)), ir(1.1, .014, 3600, 23, 1.2), -17, .6)
def indra(x, fx=None):
    """weather, a long way off, that has found words"""
    n = len(x); y = shelf(x, 200, 4) + fit(rubber(x, .5, 1, 'shifted'), n) * .4; y = y - band(y, lo=4200, n=1) * .55; r = rng(29); m = n + int(1.1 * SR); e = fit(env(x, 90), m); e = S.lfilter([1 - .99994], [1, -.99994], e) * 2.2 + e * .35
    roll = band(r.standard_normal(m), 30, 210) * (1 + .8 * band(r.standard_normal(m), hi=7) * 30).clip(.2, 2.2) * e; y = room(y, ir(3.0, .06, 1500, 31, 3.2), -11, 1.1); return compress(y + roll * 2.4, -22, 2)
CHAIN = {k: globals()[k] for k in ('arani', 'dadhichi', 'tvashtr', 'vritra', 'shushna', 'yantra', 'indra')}

def trim(x, thr=-46, head=.03, tail=.06):
    e = 20 * np.log10(env(x, 6) + 1e-7); top = e.max(); on = np.where(e > top + thr)[0]; a = max(0, on[0] - int(head * SR)); b = min(len(x), on[-1] + int(tail * SR)); y = x[a:b].copy(); f = int(.008 * SR); y[:f] *= np.linspace(0, 1, f); f = int(.03 * SR); y[-f:] *= np.linspace(1, 0, f); return y
def gaps(x, floor=-36, lo=.03):
    """the silences inside a line: [(start, end)] in samples"""
    e = 20 * np.log10(env(x, 5) + 1e-7); q = np.concatenate([[0], (e < e.max() + floor).astype(int), [0]]); d = np.diff(q); a, b = np.where(d == 1)[0], np.where(d == -1)[0]; return [(int(u), int(v)) for u, v in zip(a, b) if v - u > lo * SR and u > .1 * SR and v < len(x) - .1 * SR]
def breathe(x, marks, stop=.5, comma=1.2, floor=-36):
    """The pauses of an actor. marks: [(place 0..1 in the text, is it the end of a sentence)]. The silence nearest to each full stop becomes at least `stop` seconds; those at commas grow by `comma`. Words stay as they were spoken."""
    G = gaps(x, floor); add = {}; n = len(x); free = list(range(len(G)))
    for p, end in sorted(marks, key=lambda m: -m[1]):
        if not free: break
        score = lambda i: (G[i][1] - G[i][0]) / SR - 1.1 * abs((G[i][0] + G[i][1]) / 2 - p * n) / SR; k = max(free, key=score)
        if abs((G[k][0] + G[k][1]) / 2 - p * n) > max(.55 * SR, .14 * n): continue
        free.remove(k); d = (G[k][1] - G[k][0]) / SR; add[k] = max(0, (max(stop, d) if end else min(stop * .8, d * comma)) - d)
    out = []; i = 0
    for k, (a, b) in enumerate(G):
        if add.get(k): m = (a + b) // 2; out += [x[i:m], np.zeros(int(add[k] * SR))]; i = m
    return np.concatenate(out + [x[i:]])
def lufs(x):
    """BS.1770 integrated loudness, mono"""
    f0, G, Q = 1681.974450955533, 3.999843853973347, .7071752369554196; K = np.tan(np.pi * f0 / SR); Vh = 10 ** (G / 20); Vb = Vh ** .4996667741545416; a0 = 1 + K / Q + K * K
    b = [(Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0]; a = [1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0]; y = S.lfilter(b, a, x)
    f0, Q = 38.13547087602444, .5003270373238773; K = np.tan(np.pi * f0 / SR); a0 = 1 + K / Q + K * K; y = S.lfilter([1, -2, 1], [1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0], y)
    n, h = int(.4 * SR), int(.1 * SR); y = np.pad(y, (0, max(0, n - len(y)))); z = np.array([(y[i:i + n] ** 2).mean() for i in range(0, len(y) - n + 1, h)]) + 1e-12; L = -.691 + 10 * np.log10(z); g = z[L > -70]
    if not len(g): return -70.
    t = -.691 + 10 * np.log10(g.mean()) - 10; g = z[(L > -70) & (L > t)]; return float(-.691 + 10 * np.log10(g.mean()))
def master(x, target=-18.0, ceil=-1.5):
    x = x * db(target - lufs(x))
    for _ in range(3):   # limiter: look-ahead gain on the 4x peaks
        up = np.abs(S.resample_poly(x, 4, 1)); pk = up[:len(x) * 4].reshape(-1, 4).max(1); need = np.minimum(1, db(ceil) / (pk + 1e-9)); w = int(.004 * SR) | 1; from_ = S.medfilt(need, 1)
        from scipy.ndimage import minimum_filter1d, uniform_filter1d
        g = uniform_filter1d(minimum_filter1d(from_, w * 2 + 1), w); x = x * g; e = target - lufs(x)
        if abs(e) < .15: break
        x = x * db(e)
    return x
def true_peak(x): return 20 * np.log10(np.abs(S.resample_poly(x, 4, 1)).max() + 1e-9)
def mp3(x, path):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '64k', '-compression_level', '0', '-map_metadata', '-1', '-id3v2_version', '0', '-write_id3v1', '0', path], input=x.astype('<f4').tobytes(), check=True)
def read(path):
    p = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-'], capture_output=True, check=True); return np.frombuffer(p.stdout, '<f4').astype(np.float64)
