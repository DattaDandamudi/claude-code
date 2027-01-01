"""VAJRA score: signal processing core. numpy + numba, 48 kHz float. No audio here comes from anyone else's loops."""
import numpy as np, numba as nb
from scipy import signal as ss
SR = 48000
TAU = 2 * np.pi

def db(x): return 10 ** (x / 20.0)
def todb(x): return 20 * np.log10(np.maximum(np.abs(x), 1e-12))

# ------------------------------------------------------------------ filters
def sos_peak(f, g, q=1.0, sr=SR):
    A = 10 ** (g / 40); w = TAU * f / sr; a = np.sin(w) / (2 * q); c = np.cos(w)
    b = np.array([1 + a * A, -2 * c, 1 - a * A]); d = np.array([1 + a / A, -2 * c, 1 - a / A]); return np.r_[b / d[0], d / d[0]][None]
def sos_shelf(f, g, hi=True, s=0.8, sr=SR):
    A = 10 ** (g / 40); w = TAU * f / sr; c = np.cos(w); al = np.sin(w) / 2 * np.sqrt((A + 1 / A) * (1 / s - 1) + 2); k = 2 * np.sqrt(A) * al; m = 1 if hi else -1
    b = np.array([A * ((A + 1) + m * (A - 1) * c + k), -2 * m * A * ((A - 1) + m * (A + 1) * c), A * ((A + 1) + m * (A - 1) * c - k)])
    d = np.array([(A + 1) - m * (A - 1) * c + k, 2 * m * ((A - 1) - m * (A + 1) * c), (A + 1) - m * (A - 1) * c - k]); return np.r_[b / d[0], d / d[0]][None]
def sos_hp(f, order=2, sr=SR): return ss.butter(order, f, 'hp', fs=sr, output='sos')
def sos_lp(f, order=2, sr=SR): return ss.butter(order, min(f, sr * .49), 'lp', fs=sr, output='sos')
def sos_bp(a, b, order=2, sr=SR): return ss.butter(order, [a, b], 'bp', fs=sr, output='sos')
def eq(x, *bands):
    """bands: ('hp',f) ('hp4',f) ('lp',f) ('lp4',f) ('pk',f,gain,q) ('hs',f,gain) ('ls',f,gain)"""
    for b in bands:
        k = b[0]
        s = sos_hp(b[1]) if k == 'hp' else sos_hp(b[1], 4) if k == 'hp4' else sos_lp(b[1]) if k == 'lp' else sos_lp(b[1], 4) if k == 'lp4' else sos_lp(b[1], 1) if k == 'lp1' else \
            sos_peak(*b[1:]) if k == 'pk' else sos_shelf(b[1], b[2], True) if k == 'hs' else sos_shelf(b[1], b[2], False)
        x = ss.sosfilt(s, x, axis=-1)
    return x

# ------------------------------------------------------------------ noise, control curves
def rng(seed): return np.random.default_rng(seed)
def drift(n, rate, r, sr=SR):
    """smooth random curve, unit-ish variance, bandwidth about `rate` Hz"""
    m = max(4, int(n / sr * rate) + 4); k = r.standard_normal(m); x = np.linspace(1, m - 2.001, n); i = x.astype(int); t = x - i
    a, b, c, d = k[i - 1], k[i], k[i + 1], k[np.minimum(i + 2, m - 1)]
    return b + .5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
def env_points(pts, n, sr=SR, curve=None):
    t = np.arange(n) / sr; p = np.array(pts, float); return np.interp(t, p[:, 0], p[:, 1])
def fade(x, a=0.003, b=0.01, sr=SR):
    x = x.copy(); na = min(int(a * sr), x.shape[-1] // 2); nb_ = min(int(b * sr), x.shape[-1] // 2)
    if na: x[..., :na] *= .5 - .5 * np.cos(np.pi * np.arange(na) / na)
    if nb_: x[..., -nb_:] *= .5 + .5 * np.cos(np.pi * np.arange(nb_) / nb_)
    return x
def decimate2(x, sr2): 
    return ss.resample_poly(x, SR, sr2)

# ------------------------------------------------------------------ strings: finite-difference stiff string over a curved bridge
@nb.njit(fastmath=True, cache=True)
def fd_string(f, tp, ap, pp, n, sr, width, t60lo, t60hi, stiff, bw, bh, k, gap, pick, hold, damp):
    """One physical string played for a whole phrase. f: pitch per sample (Hz); tp, ap, pp: pluck times (samples), amplitudes, positions.
    Explicit scheme for a stiff lossy string whose far end lies over a one-sided curved bridge (jawari): the string wraps and slaps the
    parabola, which is what makes the tanpura, veena and sitar buzz. bw: bridge width as a fraction of the string, bh: bridge drop at the
    speaking edge, gap: thread offset, pick: 0 bridge force .. 1 string velocity, hold: seconds of plectrum contact, damp: touch at a new pluck."""
    fmax = 0.0
    for i in range(n):
        if f[i] > fmax: fmax = f[i]
    dt = 1.0 / sr; wh = 2 * np.pi * 4000.0; s1 = max(0.0, (6.908 / t60hi - 6.908 / t60lo)) / ((wh / (2.0 * fmax)) ** 2)
    c2 = (2 * fmax * dt) ** 2 + 4 * s1 * dt; N = int(0.995 / np.sqrt(0.5 * (c2 + np.sqrt(c2 * c2 + 16 * (stiff * 2 * fmax * dt) ** 2))))
    if N > 1100: N = 1100
    h = 1.0 / N; u = np.zeros(N + 1); v = np.zeros(N + 1); w = np.zeros(N + 1); b = np.full(N + 1, -1e9); nbk = max(1, int(bw * N)) if bw > 0 else 0
    for i in range(N - nbk, N + 1):
        x = (N - i) / max(1, nbk); b[i] = -bh * x * x - gap * (1.0 if x > .25 else 0.0)
    wd = max(1.5, width * N); s0 = 6.908 / t60lo; out = np.zeros(n); nh = max(2, int(hold * sr)); d0 = 1.0 / (1.0 + s0 * dt); e = 0; pu = int(N * .31); mu = max(3, int(N * .012)); cur = -1
    for t in range(n):
        while e < len(tp) and t >= tp[e]: cur = e; e += 1
        c = 2.0 * f[t]; lam2 = (c * dt / h) ** 2; mu2 = (stiff * c * dt / (h * h)) ** 2; z = 2 * s1 * dt / (h * h); F = 0.0
        for i in range(1, N):
            d2 = u[i + 1] - 2 * u[i] + u[i - 1]; d2p = v[i + 1] - 2 * v[i] + v[i - 1]
            um2 = u[i - 2] if i > 1 else -u[1]; up2 = u[i + 2] if i < N - 1 else -u[N - 1]
            w[i] = (2 * u[i] - v[i] + s0 * dt * v[i] + lam2 * d2 - mu2 * (up2 - 4 * u[i + 1] + 6 * u[i] - 4 * u[i - 1] + um2) + z * (d2 - d2p)) * d0
        if cur >= 0 and t - tp[cur] < nh:
            g = ap[cur] * np.sin(0.5 * np.pi * (t - tp[cur]) / nh); p = pp[cur] * N
            for i in range(max(1, int(p - 3 * wd)), min(N, int(p + 3 * wd) + 1)):
                w[i] += np.exp(-((i - p) / wd) ** 2) * 0.35 * (g - w[i])
            if damp > 0:
                for i in range(1, N): w[i] -= damp * (w[i] - u[i])
        for i in range(N - nbk, N):
            pen = b[i] - w[i]
            if pen > 0: w[i] += k * pen; F += k * pen
        out[t] = (1 - pick) * (lam2 * (w[N - 1] - w[N]) + F * 0.5) * N / 60.0 + pick * (w[pu] - u[pu]) * 20.0
        for i in range(1, N):
            v[i] = u[i]; u[i] = w[i]
    return out

STRING = dict(pos=.13, width=.008, amp=.04, t60lo=6.0, t60hi=1.6, stiff=2e-4, bw=.0, bh=.0, k=.1, gap=0.0, pick=.15, hold=.0015, damp=0.0)
def string(f, dur, hits=((0, 1, None),), sr2=2 * SR, **kw):
    """f: Hz, scalar or array at SR; hits: (seconds, relative strength, position|None)"""
    d = {**STRING, **kw}; n = int(dur * sr2)
    fa = np.full(n, float(f)) if np.isscalar(f) else np.interp(np.arange(n) / sr2, np.arange(len(f)) / SR, f)
    y = fd_string(fa, np.array([h[0] * sr2 for h in hits], float), np.array([h[1] * d['amp'] for h in hits], float), np.array([d['pos'] if h[2] is None else h[2] for h in hits], float), n, float(sr2),
                  d['width'], d['t60lo'], d['t60hi'], d['stiff'], d['bw'], d['bh'], d['k'], d['gap'], d['pick'], d['hold'], d['damp'])
    return ss.resample_poly(ss.sosfilt(sos_hp(25, 2, sr2), y), SR, sr2)[:int(dur * SR)]

# ------------------------------------------------------------------ modal banks
@nb.njit(fastmath=True, cache=True)
def modal(freqs, amps, t60s, phases, n, sr, bend, bend_t):
    """sum of decaying partials; bend multiplies every frequency by 1+bend*exp(-t/bend_t) (drum skin tension)"""
    out = np.zeros(n)
    for m in range(len(freqs)):
        if freqs[m] >= sr * .46: continue
        ph = phases[m]; a = amps[m]; dec = np.exp(-6.908 / (t60s[m] * sr)); w = 2 * np.pi * freqs[m] / sr; b = bend; bd = np.exp(-1.0 / (bend_t * sr))
        for i in range(n):
            out[i] += a * np.sin(ph); ph += w * (1 + b); a *= dec; b *= bd
            if a < 1e-7 and a > -1e-7: break
    return out

@nb.njit(fastmath=True, cache=True)
def svf_bp(x, f, q, sr):
    """time-varying band-pass (TPT state variable), f per sample"""
    out = np.zeros(len(x)); a = 0.0; b = 0.0
    for i in range(len(x)):
        g = np.tan(np.pi * min(f[i], sr * .45) / sr); k = 1.0 / q; d = 1.0 / (1 + g * (g + k)); v1 = d * (a + g * (x[i] - b)); v2 = b + g * v1; a = 2 * v1 - a; b = 2 * v2 - b; out[i] = k * v1
    return out

@nb.njit(fastmath=True, cache=True)
def reson(x, f, bw, sr):
    """time-varying two-pole resonator, peak gain 1; f, bw per sample"""
    out = np.zeros(len(x)); y1 = 0.0; y2 = 0.0
    for i in range(len(x)):
        r = np.exp(-np.pi * bw[i] / sr); c = 2 * r * np.cos(2 * np.pi * f[i] / sr); a0 = (1 - r) * np.sqrt(1 - 2 * r * np.cos(4 * np.pi * f[i] / sr) + r * r)
        y = a0 * x[i] + c * y1 - r * r * y2; y2 = y1; y1 = y; out[i] = y
    return out

# ------------------------------------------------------------------ sample playback along a pitch curve
@nb.njit(fastmath=True, cache=True)
def play_curve(x, rate, ls, le, xf):
    """cubic interpolation through x with a per-sample rate; between ls and le it loops with a crossfade of xf samples. ls<0: no loop"""
    n = len(rate); out = np.zeros(n); p = 1.0; L = len(x)
    def rd(q):
        i = int(q); t = q - i
        if i < 1 or i > L - 3: return 0.0
        a, b, c, d = x[i - 1], x[i], x[i + 1], x[i + 2]
        return b + .5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
    for i in range(n):
        if ls >= 0 and p >= le: p -= (le - ls)
        v = rd(p)
        if ls >= 0 and p > le - xf and p - (le - ls) > 1:
            k = (p - (le - xf)) / xf; v = v * np.cos(k * np.pi / 2) + rd(p - (le - ls)) * np.sin(k * np.pi / 2)
        out[i] = v; p += rate[i]
        if p > L - 3 and ls < 0: break
    return out

@nb.njit(fastmath=True, cache=True)
def harmonics(f, amps, jit, sr):
    """additive voice: f per sample; amps[h, n] amplitude per harmonic at control rate (ctl samples), linear interpolation"""
    H, C = amps.shape; n = len(f); out = np.zeros(n); ctl = n / (C - 1)
    for h in range(H):
        ph = jit[h]
        for i in range(n):
            ph += 2 * np.pi * f[i] * (h + 1) / sr
            if f[i] * (h + 1) < sr * .45:
                x = i / ctl; j = int(x); 
                if j > C - 2: j = C - 2
                t = x - j; out[i] += (amps[h, j] * (1 - t) + amps[h, j + 1] * t) * np.sin(ph)
    return out

@nb.njit(fastmath=True, cache=True)
def glottal(f, oq, tilt, jitter, seed, sr):
    """differentiated glottal flow (Rosenberg style) with jitter; returns pulse and the open-phase window used to gate breath"""
    np.random.seed(seed); n = len(f); out = np.zeros(n); win = np.zeros(n); ph = 0.0; jf = 1.0; am = 1.0; lp = 0.0
    for i in range(n):
        ph += f[i] * jf / sr
        if ph >= 1: ph -= 1; jf = 1 + jitter * np.random.randn(); am = 1 + jitter * 6 * np.random.randn()
        o = oq[i]
        if ph < o:
            x = ph / o; g = (x * (2 - 3 * x)) * 1.0; win[i] = x * x * (1 - x) * 6.75
        elif ph < o + .04: g = -1.0 * (1 - (ph - o) / .04) 
        else: g = 0.0
        lp += tilt[i] * (g * am - lp); out[i] = lp
    return out, win

# ------------------------------------------------------------------ reverb: synthesised impulse responses
def ir_space(kind, seed=1):
    """hall: broad warm concert space. well: a 24 m stone stepwell, long, dark, with slaps off facing walls. forge: dense low cavern. room: close stone."""
    P = dict(hall=dict(t=(3.0, 2.7, 2.2, 1.5, .8), pre=.024, size=24, n=18, er=.5, dens=.018),
             well=dict(t=(4.6, 5.2, 4.2, 2.4, 1.0), pre=.03, size=34, n=26, er=.75, dens=.05),
             forge=dict(t=(3.6, 3.0, 2.2, 1.3, .6), pre=.018, size=20, n=22, er=.7, dens=.02),
             sky=dict(t=(3.2, 4.0, 4.4, 3.0, 1.6), pre=.045, size=60, n=10, er=.25, dens=.09),
             room=dict(t=(.9, .8, .7, .5, .35), pre=.006, size=7, n=20, er=.9, dens=.006))[kind]
    r = rng(seed); T = max(P['t']); n = int(SR * (T * 1.05 + .1)); t = np.arange(n) / SR; out = np.zeros((2, n)); edges = (20, 220, 700, 2200, 6000, 18000)
    for c in range(2):
        for b in range(5):
            z = r.standard_normal(n); z = ss.sosfiltfilt(ss.butter(2, [edges[b], edges[b + 1]], 'bp', fs=SR, output='sos'), z)
            build = 1 - np.exp(-np.maximum(t - P['pre'], 0) / P['dens']); out[c] += z * 10 ** (-3 * t / P['t'][b]) * build * (1, 1, .9, .62, .3)[b]
        out[c, :int(P['pre'] * SR)] = 0
    out[1] = .25 * out[0] + .97 * out[1]; out /= np.sqrt((out ** 2).sum(-1).mean())
    er = np.zeros((2, n))
    for k in range(P['n']):
        d = P['size'] / 343 * (.25 + 1.6 * (k / P['n']) ** 1.1 + .12 * r.random()); a = P['er'] * .5 * .86 ** k * (1 if r.random() > .4 else -1); i = int(d * SR)
        pan = r.uniform(-1, 1); w = int(4 + k * 1.2); g = np.hanning(w + 2); g /= g.sum()
        if kind == 'well' and k % 4 == 0: a *= 1.5
        er[0, i:i + w + 2] += g * a * np.cos((pan + 1) * np.pi / 4); er[1, i + 7:i + 7 + w + 2] += g * a * np.sin((pan + 1) * np.pi / 4)
    return ss.sosfilt(sos_hp(35), out * .8 + er, axis=-1)

# ------------------------------------------------------------------ dynamics, loudness
def true_peak(x, os=4):
    x = np.atleast_2d(x); return max(np.abs(ss.resample_poly(c, os, 1)).max() for c in x)
def _kw():
    return np.r_[[[1.53512485958697, -2.69169618940638, 1.19839281085285, 1, -1.69065929318241, .73248077421585]], [[1, -2, 1, 1, -1.99004745483398, .99007225036621]]]
def lufs(x, gate=True, block=.4):
    """ITU-R BS.1770-4 integrated loudness (48 kHz)"""
    y = ss.sosfilt(_kw(), np.atleast_2d(x), axis=-1); n = int(block * SR); hop = n // 4
    c = np.cumsum(np.pad((y ** 2).sum(0), (1, 0))); idx = np.arange(0, max(1, y.shape[-1] - n + 1), hop); ms = (c[np.minimum(idx + n, len(c) - 1)] - c[idx]) / n
    l = -.691 + 10 * np.log10(np.maximum(ms, 1e-12))
    if not gate: return l
    a = ms[l > -70]; 
    if not len(a): return -99.
    th = -.691 + 10 * np.log10(a.mean()) - 10; a = ms[(l > -70) & (l > th)]; return -.691 + 10 * np.log10(a.mean())

@nb.njit(cache=True)
def _smooth_gain(g, att, rel):
    out = np.empty(len(g)); s = 1.0
    for i in range(len(g)):
        k = att if g[i] < s else rel; s += (g[i] - s) * k; out[i] = s
    return out
def limiter_gain(x, ceil, look=.004, rel=.12):
    """look-ahead gain curve for a stereo signal, oversampled peak detection"""
    from scipy.ndimage import minimum_filter1d, uniform_filter1d
    pk = np.zeros(x.shape[-1])
    for c in x: 
        o = np.abs(ss.resample_poly(c, 4, 1)).reshape(-1, 4).max(1); pk = np.maximum(pk, o)
    g = np.minimum(1, ceil / np.maximum(pk, 1e-9)); w = int(look * SR) * 2 + 1
    g = minimum_filter1d(g, w); g = _smooth_gain(g, 1.0, 1 - np.exp(-1 / (rel * SR))); return uniform_filter1d(np.minimum(g, minimum_filter1d(g, 3)), w // 2 * 2 + 1)
def comp_gain(x, thr, ratio, att=.02, rel=.25, knee=6):
    e = ss.sosfilt(sos_hp(90, 1), np.sqrt((x ** 2).mean(0) + 1e-12) if 0 else x.mean(0)); e = np.sqrt(ss.sosfilt(sos_lp(12, 1), e ** 2).clip(1e-12)); l = 20 * np.log10(e); o = l - thr
    gr = np.where(o < -knee / 2, 0, np.where(o > knee / 2, o * (1 - 1 / ratio), (1 - 1 / ratio) * (o + knee / 2) ** 2 / (2 * knee)))
    return _smooth_gain(10 ** (-gr / 20), 1 - np.exp(-1 / (att * SR)), 1 - np.exp(-1 / (rel * SR)))

# ------------------------------------------------------------------ pitch tracking (YIN), for tuning samples and checking the raga
def yin(x, fmin=50, fmax=1600, sr=SR, hop=480, win=2048, thr=.15):
    """returns times, f0 (0 when unvoiced), rms"""
    tau = int(sr / fmin) + 2; W = win; n = (len(x) - W - tau) // hop
    if n < 1: return np.zeros(0), np.zeros(0), np.zeros(0)
    F = np.zeros(n); R = np.zeros(n); nf = 1 << int(np.ceil(np.log2(W + tau * 2)))
    for k in range(n):
        s = x[k * hop:k * hop + W + tau]; a = s[:W]; R[k] = np.sqrt((a ** 2).mean())
        if R[k] < 1e-5: continue
        ac = np.fft.irfft(np.fft.rfft(s, nf) * np.conj(np.fft.rfft(a, nf)), nf)[:tau]; e = np.cumsum(np.r_[0, s ** 2]); d = e[W] + (e[W:W + tau] - e[:tau]) - 2 * ac
        cm = np.cumsum(d[1:]); dn = np.ones(tau); dn[1:] = d[1:] * np.arange(1, tau) / np.maximum(cm, 1e-12); lo = int(sr / fmax); q = np.where(dn[lo:] < thr)[0]
        if len(q):
            i = q[0] + lo
            while i + 1 < tau and dn[i + 1] < dn[i]: i += 1
            if 0 < i < tau - 1:
                a_, b_, c_ = dn[i - 1], dn[i], dn[i + 1]; den = a_ - 2 * b_ + c_; i = i + (.5 * (a_ - c_) / den if den else 0)
            F[k] = sr / i
    return np.arange(n) * hop / sr, F, R
