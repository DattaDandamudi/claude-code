"""The orchestra. Physical models (tanpura, veena, sarod), spectral models (bansuri, sarangi, voice, conch), modal percussion, and CC0/MIT multisamples."""
import numpy as np, hashlib
from functools import lru_cache
from scipy import signal as ss
from dsp import *
from samples import Multi, SFI, find, load, hz as midihz
from raga import SA, CENTS, RAGA, hz as shz, cents, curve, smooth

import os, tempfile, inspect, functools
_CD = os.environ.get('VAJRA_MUSIC_CACHE', os.path.join(tempfile.gettempdir(), 'vajra-music', 'cache'))
def disk(fn):
    """keeps rendered phrases on disk, keyed by the arguments and the function's own source"""
    src = inspect.getsource(fn)
    @functools.wraps(fn)
    def g(*a, **k):
        os.makedirs(_CD, exist_ok=True); p = f"{_CD}/{fn.__name__}_{hashlib.md5((src + repr(a) + repr(sorted(k.items()))).encode()).hexdigest()}.npy"
        if os.path.exists(p): return np.load(p).astype(float)
        y = fn(*a, **k); np.save(p + '.tmp.npy', np.asarray(y, np.float32)); os.replace(p + '.tmp.npy', p); return y
    return g
def st(x, pan=0.0, width=.00025):
    """mono to stereo: level and a small arrival-time difference"""
    a = (pan + 1) * np.pi / 4; d = int(abs(pan) * width * SR); l, r = x * np.cos(a) * 1.414, x * np.sin(a) * 1.414
    if d: 
        if pan > 0: l = np.r_[np.zeros(d), l[:-d]]
        else: r = np.r_[np.zeros(d), r[:-d]]
    return np.stack([l, r])
def norm(x, rms=.1, top=.2): 
    """scale so the loudest `top` fraction of 50 ms frames has this rms"""
    m = np.atleast_2d(x).mean(0) if np.ndim(x) > 1 else x; n = max(1, len(m) // 2400); e = np.sort(np.array([np.sqrt((m[i * 2400:(i + 1) * 2400] ** 2).mean()) for i in range(n)])); k = max(1, int(n * top)); return x * rms / (e[-k:].mean() + 1e-9)
def conv(x, ir, mix, n=None):
    y = ss.oaconvolve(x, ir)[:n or len(x)]; return x[:len(y)] * (1 - mix) + y * mix

# ------------------------------------------------------------------ bodies and sympathetic strings
@lru_cache(20)
def body(kind):
    P = dict(veena=(7, .35, [(118, .9, 30), (205, 1.0, 24), (330, .8, 22), (470, .5, 20), (760, .4, 18), (1250, .35, 16), (2100, .25, 14), (3200, .14, 12)], 60),
             sarod=(8, .2, [(155, .7, 9), (290, 1.0, 8), (430, .9, 9), (690, .7, 10), (1100, .7, 9), (1900, .6, 9), (2900, .4, 9), (4200, .25, 8)], 50),
             sarangi=(9, .18, [(260, .6, 9), (420, .9, 10), (640, 1.0, 9), (980, .9, 9), (1450, .8, 10), (2300, .7, 9), (3100, .55, 9), (4300, .25, 8)], 60),
             tanpura=(10, .4, [(95, .6, 14), (172, .9, 16), (262, 1.0, 18), (410, .7, 18), (620, .6, 18), (950, .5, 18), (1600, .4, 18), (2600, .3, 16)], 70))[kind]
    r = rng(P[0]); n = int(P[1] * SR); t = np.arange(n) / SR; y = np.zeros(n)
    for f, a, q in P[2]: y += a * np.sin(TAU * f * t + r.uniform(0, 6)) * np.exp(-np.pi * f / q * t) * f / 400
    for _ in range(P[3]): f = np.exp(r.uniform(np.log(180), np.log(7000))); q = r.uniform(14, 40); y += .16 * np.sin(TAU * f * t + r.uniform(0, 6)) * np.exp(-np.pi * f / q * t) * f / 500 * (800 / max(800, f)) ** .6
    y[0] += 2.; return y / np.sqrt((np.abs(np.fft.rfft(y, 65536)) ** 2).mean())
@lru_cache(20)
def taraf(raga, seed=3):
    """impulse response of the sympathetic strings, tuned to the raga"""
    r = rng(seed); n = int(3.2 * SR); t = np.arange(n) / SR; y = np.zeros((2, n))
    for o in (0, 1):
        for s in RAGA[raga]['scale']:
            f0 = shz(s, raga, o) * 2 ** (r.normal(0, 2) / 1200); w = 1.3 if s in 'SPm' else .8
            for k in range(1, 9):
                if f0 * k > 6500: break
                y[r.integers(2)] += w * k ** -.55 * np.sin(TAU * f0 * k * t + r.uniform(0, 6)) * np.exp(-6.9 * t / (3.0 / k ** .45)); 
    y *= 1 - np.exp(-t / .004); return y / np.sqrt((np.abs(np.fft.rfft(y, 1 << 18)) ** 2).mean())
def ring(x, raga, amt): 
    """adds stereo halo from sympathetic strings to a mono signal; returns stereo"""
    ir = taraf(raga); m = len(x) + int(2.5 * SR); e = eq(x, ('hp', 200)); return np.stack([np.r_[x, np.zeros(m - len(x))] + amt * ss.oaconvolve(e, c)[:m] for c in ir])

# ------------------------------------------------------------------ tanpura
@lru_cache(64)
def tanpura_pluck(f, var):
    r = rng(int(f * 10) + var * 7); low = f < 100
    y = string(f * 2 ** (r.normal(0, .8) / 1200), 9.0, hits=((0, r.uniform(.9, 1.1), r.uniform(.36, .5)),), amp=.042 if low else .056, width=.035, t60lo=17, t60hi=4.2, bw=.02 if low else .028, bh=.0001, gap=.0015, k=.1, pick=r.uniform(.08, .2), hold=.004)
    y = conv(y, body('tanpura'), .55); y = eq(y, ('hp', 55), ('pk', 210, 3, .8), ('hs', 5200, -7), ('pk', 2600, -2, 1)); return fade(norm(y, .1, .15), .002, 2.5)
@disk
def tanpura(first, raga, dur, cycle, seed=0, first2=None):
    """continuous four-string drone: first string (Pa, Ma, Ni or Dha), Sa, Sa, kharaj Sa. Returns stereo with tail; `cycle` seconds must divide dur."""
    r = rng(seed); n = int((dur + 9) * SR) + 10; out = np.zeros((2, n)); cyc = int(round(dur / cycle))
    fs = [shz(first, raga), SA, SA * 2 ** (1.1 / 1200), SA / 2]; at = (0, .27, .5, .74); pan = (-.35, .1, .3, -.1)
    for c in range(cyc):
        for i in range(4):
            f = shz(first2, raga) if (i == 0 and first2 and c % 2) else fs[i]; y = tanpura_pluck(round(f, 3), int(r.integers(3))); t = (c + at[i]) * cycle + r.normal(0, .012); t = t % dur; a = int(t * SR); out[:, a:a + len(y)] += st(y, pan[i]) * r.uniform(.82, 1.05) * (1, .8, .76, 1.1)[i]
    return out

# ------------------------------------------------------------------ plucked leads
def _hits(ev, r, pos, every=1.5):
    """pluck times. Long notes are struck again, softer, before they die away under the left hand"""
    h = []
    for a, d, v, k in ev:
        if k: h.append((max(0, a + r.normal(0, .004)), .55 + .6 * v, float(np.clip(r.normal(pos, .012), .05, .3))))
        m = int(d / every)
        for i in range(1, m + 1 if d - m * every > .6 else m): h.append((a + i * every * r.uniform(.96, 1.04), (.55 + .6 * v) * .68, float(np.clip(r.normal(pos, .012), .05, .3))))
    return tuple(h)
@disk
def veena(ph, matra, raga, seed=0, octave=0, tail=2.6, halo=.7):
    f, ev = curve(ph, matra, raga, tail, .05, seed, 2., octave, True); r = rng(seed + 99)
    y = string(f, len(f) / SR, _hits(ev, r, .14, 2.1), amp=.05, width=.012, t60lo=6.5, t60hi=2.0, bw=.03, bh=.0005, gap=.0006, k=.1, pick=.2, hold=.0022, damp=.02)
    y = conv(y, body('veena'), .6); y = eq(y, ('hp', 75), ('pk', 260, 2.5, .9), ('hs', 5000, -5)); return fade(ring(norm(y, .1, .25), raga, halo * .02), .001, .6)
@disk
def sarod(ph, matra, raga, seed=0, octave=0, tail=1.8, halo=.5, drive=1.0):
    f, ev = curve(ph, matra, raga, tail, .045, seed, 2., octave, True); r = rng(seed + 55)
    y = string(f, len(f) / SR, _hits(ev, r, .1, 1.35), amp=.05, width=.007, t60lo=2.6, t60hi=.75, bw=.012, bh=.0022, gap=0, k=.12, pick=.3, hold=.0011, damp=.04)
    n = len(y); nz = np.zeros(n)
    for a, d, v, k in ev:
        if k: i = int(a * SR); m = min(1800, n - i); nz[i:i + m] += r.standard_normal(m) * np.exp(-np.arange(m) / 230) * v
    y = y / (np.abs(y).max() + 1e-9) + .035 * ss.sosfilt(sos_bp(700, 5200), nz)
    y = conv(y, body('sarod'), .65); y = eq(y, ('hp', 95), ('pk', 300, 2, .9), ('pk', 1900, 1.5, .8), ('hs', 6500, -3)); return fade(ring(norm(y, .1, .25), raga, halo * .02), .0005, .5)

# ------------------------------------------------------------------ breath and bow
def _env(ev, n, r, att, dip, rel, tail, arch=.35):
    """amplitude curve of a phrase: breath arch, soft dips at note changes, re-attacks"""
    t = np.arange(n) / SR; T = ev[-1][0] + ev[-1][1]; e = smooth(t / att) * (1 - smooth((t - T + rel * .3) / rel)); v = np.interp(t, [a + .03 for a, *_ in ev], [q[2] for q in ev]); v = ss.sosfiltfilt(sos_lp(6, 1), v)
    e = e * v * (1 - arch + arch * np.sin(np.pi * np.clip(t / T, .0, 1) ** .8) ** .7)
    for a, d, vv, k in ev[1:]: e *= 1 - (.72 if k else dip) * np.exp(-((t - a + .012) / (.03 if k else .035)) ** 2)
    return np.maximum(e, 0)
@disk
def bansuri(ph, matra, raga, seed=0, octave=1, tail=.35, air=1.0):
    f, ev = curve(ph, matra, raga, tail, .065, seed, 5., octave); n = len(f); r = rng(seed + 11); e = _env(ev, n, r, .07, .16, .22, tail); t = np.arange(n) / SR
    vib = 1 + .06 * drift(n, 5, r) + .05 * np.sin(TAU * 5.2 * t + 2 * drift(n, 1, r)) * smooth((t - .4) / .8); e = e * vib
    C = max(8, n // 240); ti = np.linspace(0, n - 1, C).astype(int); fc = f[ti]; ec = np.clip(e[ti], 0, 1.3); reg = np.clip(np.log2(fc / 300) / 1.3, 0, 1)      # 0 low register, 1 high
    lo = np.array([0, -5, -9, -18, -21, -29, -33, -40, -44]); hi = np.array([0, -13, -21, -31, -37, -45, -52, -58, -64]); H = len(lo); A = np.zeros((H, C))
    for h in range(H): A[h] = 10 ** ((lo[h] * (1 - reg) + hi[h] * reg + (ec - .8) * 9 * min(h, 4) / 2 + 1.3 * drift(C, 9, r, 200)) / 20) * ec
    y = harmonics(f, A, r.uniform(0, 6, H), SR) * .5
    nz = r.standard_normal(n); br = np.zeros(n)
    for h, g in ((1, 1.), (2, .75), (3, .5), (4, .3)): br += g * reson(nz, f * h * (1 + .002 * h), np.full(n, 55. + 45 * h), SR) * 1.0
    airn = ss.sosfilt(sos_bp(1800, 7500, 1), nz) * .05; jet = .32 + .25 * drift(n, 8, r).clip(-1, 1)
    chiff = np.zeros(n)
    for a, d, v, k in ev:
        if k: chiff += v * np.exp(-((t - a - .016) / .02) ** 2)
    y = y + (br * .095 * jet + airn * .22) * air * np.sqrt(np.maximum(e, 0)) + chiff * (br * .16 + airn * .7) * air
    y = eq(y, ('hp', 170), ('pk', 1100, 1.5, .7), ('hs', 7000, -4)); return fade(norm(y, .1, .4), .002, .05)
@disk
def sarangi(ph, matra, raga, seed=0, octave=0, tail=.3, halo=.6, grit=1.0):
    f, ev = curve(ph, matra, raga, tail, .085, seed, 6., octave); n = len(f); r = rng(seed + 21); e = _env(ev, n, r, .09, .12, .2, tail, .25); t = np.arange(n) / SR; f = f * (1 + .0012 * drift(n, 40, r))
    C = max(8, n // 240); ti = np.linspace(0, n - 1, C).astype(int); ec = np.clip(e[ti], 0, 1.3); fc = f[ti]; H = 34; A = np.zeros((H, C))
    for h in range(H): k = h + 1; A[h] = ec * k ** -(1.05 + .5 * (1 - ec)) * (1 + .18 * drift(C, 11, r, 200)) * np.clip(1.15 - fc * k / 11000, 0, 1)
    y = harmonics(f, A, r.uniform(0, 6, H), SR) * .4
    bow = ss.sosfilt(sos_bp(900, 6500, 1), r.standard_normal(n)) * (.45 + .55 * np.maximum(0, np.sin(np.cumsum(TAU * f / SR)))) * e * .05 * grit; y = y + bow
    y = conv(y, body('sarangi'), .75); y = eq(y, ('hp', 130), ('pk', 2600, -2.5, 1.2), ('hs', 5200, -6)); return fade(ring(norm(y, .1, .4), raga, halo * .02), .002, .5)
VOWEL = dict(aa=((800, 90, 1), (1180, 100, .7), (2750, 140, .32), (3400, 170, .22), (4600, 250, .08)), oh=((520, 80, 1), (900, 90, .5), (2600, 140, .16), (3300, 170, .12), (4500, 250, .05)), oo=((350, 70, 1), (700, 80, .3), (2500, 150, .07), (3250, 170, .06), (4400, 250, .02)), ee=((330, 60, 1), (2250, 130, .4), (2950, 150, .3), (3600, 180, .18), (4700, 250, .05)))
@disk
def voice(ph, matra, raga, seed=0, octave=1, tail=.35, size=1.0, vowels=('aa', 'oh'), breath=1.0, n_sing=1, spread=7.):
    """wordless aakar alap. Source-filter: glottal flow pulses, breath gated by the open phase, five formants that move between vowels."""
    out = 0
    for s in range(n_sing):
        f, ev = curve(ph, matra, raga, tail, .09, seed + s * 31, 6. + s * 1.5, octave); n = len(f); r = rng(seed + 31 + s * 7); t = np.arange(n) / SR; e = _env(ev, n, r, .11, .07, .28, tail, .3); f = f * 2 ** (r.normal(0, spread if s else 0) / 1200)
        vb = smooth((t - .5) / .9) * np.sin(TAU * np.cumsum(5.3 + .35 * drift(n, 1.5, r)) / SR); f = f * 2 ** (13 * vb / 1200); src, win = glottal(f, .62 - .12 * np.clip(e, 0, 1), .22 + .3 * np.clip(e, 0, 1), .006, seed + s, SR)
        nz = ss.sosfilt(sos_hp(900, 1), r.standard_normal(n)); src = src + nz * (.03 + .16 * win) * .22 * breath
        m = smooth(.5 + .5 * drift(n, .45, r)); m = np.clip(m * .7 + .5 * (1 - np.clip(e * 1.2, 0, 1)), 0, 1); V0, V1 = VOWEL[vowels[0]], VOWEL[vowels[1]]; y = 0
        for k in range(5):
            ff = (V0[k][0] * (1 - m) + V1[k][0] * m) * size * (1 + .012 * drift(n, 2, r)); ff = np.maximum(ff, f * (1.02 if k == 0 else 1.0)) if k < 1 else ff; g = V0[k][2] * (1 - m) + V1[k][2] * m
            y = y + reson(src, ff, np.full(n, float(V0[k][1]) * 1.1), SR) * g * (1 if k % 2 == 0 else -1)
        d = int(SR * r.uniform(0, .022)) * (s > 0); y = np.r_[np.zeros(d), y * e][:n]; out = out + y
    out = eq(out, ('hp', 150), ('pk', 3000, 2, 1), ('hs', 8000, -3)); return fade(norm(out, .1, .4), .002, .06)
_shen = None
@disk
def shehnai(ph, matra, raga, seed=0, octave=1, tail=.25):
    global _shen; _shen = _shen or SFI(111); f, ev = curve(ph, matra, raga, tail, .07, seed, 7., octave); n = len(f); r = rng(seed + 41); e = _env(ev, n, r, .05, .1, .15, tail, .2)
    y = _shen.note(f, (n - 2) / SR - .05, .8, .01, .05).mean(0); y = np.r_[y, np.zeros(max(0, n - len(y)))][:n] * e * (1 + .05 * drift(n, 7, r)); nz = ss.sosfilt(sos_bp(1500, 6000, 1), r.standard_normal(n)) * e * .004
    y = eq(y + nz, ('hp', 280), ('pk', 1300, 2, .8), ('pk', 3200, -3, 1.2), ('hs', 6000, -6)); return fade(norm(y, .1, .4), .002, .05)
def conch(f, dur, vel=.8, seed=0):
    """shankha: lip-blown shell. Slow swell, a scoop up to the note, brightness that follows pressure"""
    n = int(dur * SR); t = np.arange(n) / SR; r = rng(seed); e = smooth(t / .35) * (1 - smooth((t - dur + .5) / .5)) * (.82 + .18 * np.sin(np.pi * t / dur)) * vel; p = f * 2 ** ((-160 * np.exp(-t / .09) + 30 * smooth((t - dur + .5) / .5) * -2 + 7 * drift(n, 3, r) + 5 * np.sin(TAU * 4.6 * t) * smooth((t - .8) / .8)) / 1200)
    C = max(8, n // 240); ti = np.linspace(0, n - 1, C).astype(int); ec = e[ti]; H = 16; A = np.zeros((H, C))
    for h in range(H): A[h] = ec * 10 ** ((-3.2 * h - 16 * (1 - np.clip(ec / .8, 0, 1)) * min(h, 5) / 5 + 1.5 * drift(C, 8, r, 200)) / 20) * (1.25 if h in (1, 2) else 1)
    y = harmonics(p, A, r.uniform(0, 6, H), SR) * .35 + reson(r.standard_normal(n), p * 2, np.full(n, 220.), SR) * e * .05 + ss.sosfilt(sos_bp(900, 4000, 1), r.standard_normal(n)) * e * .012
    return fade(norm(eq(y, ('hp', 140), ('pk', 620, 3, 1.2), ('pk', 1500, 2, 1.2), ('hs', 4500, -6)), .1, .5), .005, .08)

# ------------------------------------------------------------------ orchestra (VSCO-2-CE, CC0) and choir (FluidR3, MIT)
R1 = r'_(?P<n>[A-G]#?-?\d)_v?(?P<v>\d)?_?(?:rr)?(?P<r>\d)?'
_orc = {}
ORC = dict(vln=('Strings/Violin Section/susVib/*.wav', (.3, .8)), vla=('Strings/Viola Section/susvib/*.wav', (.3, .8)), vc=('Strings/Cello Section/susvib/*.wav', (.3, .8)), cb=('Strings/Solo Contrabass/SusVib/*.wav', (.3, .8)),
           vlnT=('Strings/Violin Section/Trem/*.wav', (.3, .8)), vlaT=('Strings/Viola Section/trem/*.wav', (.3, .8)), vcT=('Strings/Cello Section/trem/*.wav', (.3, .8)), cbT=('Strings/Solo Contrabass/Trem/*.wav', (.3, .8)),
           vlnS=('Strings/Violin Section/Spic/*.wav', None), vlaS=('Strings/Viola Section/spic/*.wav', None), vcS=('Strings/Cello Section/spic/*.wav', None), cbS=('Strings/Solo Contrabass/Spic/*.wav', None),
           hn=('Brass/F Horn/sus/*.wav', (.35, .75)), tbn=('Brass/Tenor Trombone/sus/*.wav', (.35, .75)), tuba=('Brass/Tuba/sus/*.wav', (.35, .75)), hnS=('Brass/F Horn/stac/*.wav', None), tbnS=('Brass/Tenor Trombone/stac/*.wav', None), tubaS=('Brass/Tuba/stac/*.wav', None))
def orc(k):
    if k not in _orc: p, l = ORC[k]; _orc[k] = Multi(find('VSCO-2-CE/' + p), R1, 1, l, k)
    return _orc[k]
ahh = None; ooh = None
def choir(f, dur, vel=.6, kind='ahh', a=.35, rel=.9):
    global ahh, ooh
    if ahh is None: ahh, ooh = SFI(52), SFI(53)
    return (ahh if kind == 'ahh' else ooh).note(f, dur, vel, a, rel)

# ------------------------------------------------------------------ modal drums, bells
MEM = np.array([1, 1.593, 2.136, 2.296, 2.653, 2.918, 3.156, 3.5, 3.6, 4.06, 4.15, 4.6])
def _burst(n, lo, hi, tau, r): return ss.sosfilt(sos_bp(lo, hi, 1), r.standard_normal(n) * np.exp(-np.arange(n) / (tau * SR)))
def drumhead(f, amps, t60, bend, bt, dur, r, ratios=MEM):
    m = len(amps); fr = f * ratios[:m] * (1 + r.normal(0, .004, m)); return modal(fr, np.array(amps, float) * r.uniform(.85, 1.15, m), np.array(t60, float), r.uniform(-.25, .25, m), int(dur * SR), float(SR), bend, bt)
HARM = np.array([1, 2.0, 3.01, 4.03, 5.06, 6.1, 7.2, 8.3])      # the black loading paste pulls a pakhawaj head into a harmonic series
@lru_cache(4)
def pakhawaj(variants=5, sa=SA, tight=False):
    """bols of the pakhawaj: a loaded right head tuned to Sa, a dough-weighted left head that bends. Returns {bol: [mono arrays]}"""
    B = {}
    def S(k, rate, g, dur=1.2): x = load('sonic-pi/etc/samples/tabla_%s.flac' % k).mean(0); x = x / np.abs(x).max(); m = int(min(dur, len(x) / rate / SR - .001) * SR); return fade(play_curve(x, np.full(m, rate), -1., -1., 1.) * g, .0003, .1)
    D1 = load('VCSL/Membranophones/Struck Membranophones/Darbuka/Darbuka_1_hit_vl2_rr1.wav').mean(0); D1 = D1 / np.abs(D1).max()
    def R(kind, r): y, x = R0(kind, r), dict(open=lambda: mix(S('tun%d' % r.integers(1, 4), .4654 * r.uniform(.995, 1.005), .55, .5 if tight else 1.2), D1[:int(.9 * SR)] * .5), rim=lambda: S('na_o', .5243 * r.uniform(.996, 1.004), 1.0), tun=lambda: S('tun2', .4654, .6), te=lambda: S('te_m', .8 * r.uniform(.95, 1.05), .7, .3), ti=lambda: S('te2', .95 * r.uniform(.95, 1.05), .6, .3))[kind](); return mix(y * .8, x)
    def L(kind, r): return mix(L0(kind, r) * .85, S('ghe%d' % r.choice([5, 6]), .7 * r.uniform(.98, 1.02), .75, .3 if tight else 1.2) if kind == 'ge' else S('ke3', .8, .6, .1))
    def R0(kind, r):
        if kind == 'open':  y = drumhead(sa, [1, .75, .42, .2, .1, .05], [q * (.55 if tight else 1) for q in (.95, .75, .5, .3, .2, .12)], .012, .03, 1.3, r, HARM); return y + .28 * _burst(len(y), 700, 4200, .006, r)
        if kind == 'rim':   y = drumhead(sa, [.18, .85, 1., .62, .35, .2, .12, .07], [.35, .7, .55, .35, .22, .15, .1, .08], .008, .02, 1.1, r, HARM); return y + .5 * _burst(len(y), 1200, 7000, .005, r)
        if kind == 'tun':   y = drumhead(sa * .995, [1, .25, .08, .03], [1.1, .5, .3, .2], .02, .05, 1.4, r, HARM); return y + .1 * _burst(len(y), 400, 2500, .008, r)
        y = drumhead(sa * 2.2, [.5, .45, .35, .3, .2], [.07, .06, .05, .04, .03], .05, .01, .25, r); return y * .8 + .75 * _burst(len(y), 600 if kind == 'te' else 900, 4800, .012 if kind == 'te' else .008, r)
    def L0(kind, r):
        if kind == 'ge': y = drumhead(66 * r.uniform(.98, 1.03), [1.5, .5, .25, .16, .1, .07], [q * (.45 if tight else 1) for q in (.85, .32, .2, .15, .1, .08)], .34, .055, 1.2, r); return y + .22 * _burst(len(y), 200, 1800, .01, r)
        y = drumhead(118, [.6, .5, .4, .3, .2, .15], [.09, .07, .06, .05, .04, .04], .1, .02, .3, r); return y * .7 + .9 * _burst(len(y), 350, 3200, .016, r)
    def mix(*a): n = max(map(len, a)); return sum(np.r_[q, np.zeros(n - len(q))] for q in a)
    for b in ('Dha', 'Dhin', 'Din', 'Ta', 'Na', 'Tin', 'Te', 'Ti', 'Ka', 'Kat', 'Ge', 'Tun', 'Dhet'):
        B[b] = []
        for v in range(variants):
            r = rng(hash_(b) + v * 101)
            y = dict(Dha=lambda: mix(R('rim', r), L('ge', r) * 1.05), Dhin=lambda: mix(R('open', r), L('ge', r)), Din=lambda: R('open', r), Ta=lambda: R('rim', r), Na=lambda: R('rim', r) * .85, Tin=lambda: R('open', r) * .7, Te=lambda: R('te', r), Ti=lambda: R('ti', r) * .8,
                     Ka=lambda: L('ka', r) * .8, Kat=lambda: mix(L('ka', r), R('te', r) * .7), Ge=lambda: L('ge', r), Tun=lambda: R('tun', r), Dhet=lambda: mix(R('te', r), L('ge', r)))[b]()
            y = np.tanh(y * .9) / .9; B[b].append(eq(y, ('hp', 38), ('pk', 3000, 2, .8)) * .33)
    return B
def hash_(s): return int(hashlib.md5(s.encode()).hexdigest()[:6], 16)
TAB = dict(Dha=['tabla_na', 'tabla_ghe2'], Dhin=['tabla_tun1', 'tabla_ghe3'], Na=['tabla_na'], Ta=['tabla_na_o'], Tin=['tabla_tun2'], Tun=['tabla_tun3'], Te=['tabla_te1'], Ti=['tabla_te2'], Ka=['tabla_ke1'], Kat=['tabla_ke2'], Ge=['tabla_ghe1'], Re=['tabla_re'], Dhet=['tabla_te1', 'tabla_ghe4'], Ghe=['tabla_ghe5'])
@lru_cache(4)
def tabla(rate=1.0):
    """CC0 one-shots from Sonic Pi, retuned so the dayan rings on Sa"""
    B = {}
    for b, names in TAB.items():
        y = None
        for i, k in enumerate(names):
            x = load('sonic-pi/etc/samples/%s.flac' % k).mean(0); x = x / (np.abs(x).max() + 1e-9); q = rate * (.931 if 'tun' in k else .9 if 'ghe' in k else 1.049); x = play_curve(x, np.full(int(len(x) / q) - 4, q), -1., -1., 1.); y = x if y is None else np.r_[y, np.zeros(max(0, len(x) - len(y)))][:max(len(x), len(y))] + np.r_[x, np.zeros(max(0, len(y) - len(x)))] * .9
        B[b] = [fade(y * .3, .0005, .03)]
    return B
@lru_cache(8)
def dundubhi(f=SA / 3, variants=4, tight=False):
    """the great war drum of the Vedas: one huge low skin, slow to speak, felt first"""
    out = []
    for v in range(variants):
        r = rng(900 + v); y = drumhead(f * r.uniform(.985, 1.015), [1.5, .62, .4, .3, .22, .18, .12, .1], [q * (.42 if tight else 1) for q in (1.5, .8, .55, .45, .35, .3, .22, .2)], .22, .07, 1.1 if tight else 2.4, r); y += (.8 if tight else .5) * _burst(len(y), 120, 900, .03, r) + (.5 if tight else .16) * _burst(len(y), 1200, 5200, .009, r)
        out.append(np.tanh(y * .8) * .5)
    return out
@lru_cache(4)
def dhol(variants=4):
    B = {'dum': [], 'tak': []}
    for v in range(variants):
        r = rng(700 + v); y = drumhead(74 * r.uniform(.98, 1.02), [1.3, .6, .4, .3, .2, .15], [.5, .3, .22, .18, .12, .1], .28, .04, .9, r) + .35 * _burst(int(.9 * SR), 300, 2600, .012, r); B['dum'].append(np.tanh(y) * .42)
        y = drumhead(235 * r.uniform(.98, 1.02), [.6, .7, .6, .5, .4, .35, .3, .25], [.14, .12, .1, .09, .08, .07, .06, .05], .05, .01, .4, r) + 1.1 * _burst(int(.4 * SR), 1400, 8000, .014, r); B['tak'].append(np.tanh(y) * .3)
    return B
def bell(f, dur=9., seed=0, bright=1.0):
    """cast temple bell: paired partials that beat"""
    r = rng(seed + 5); rt = np.array([.5, 1, 1.19, 1.5, 2, 2.52, 2.66, 3.01, 4.02, 5.1, 5.43, 6.8, 8.2]); am = np.array([.55, .8, .5, .22, 1., .35, .3, .4, .28, .2, .16, .12, .08]); ts = np.array([1., .75, .55, .5, .42, .3, .28, .25, .18, .13, .12, .09, .07]) * dur
    fr = np.r_[rt * f, rt * f * (1 + r.uniform(.0006, .0026, len(rt)))]; a = np.r_[am, am * r.uniform(.4, .9, len(rt))] * np.r_[rt, rt] ** (-.15 / bright); y = modal(fr, a, np.r_[ts, ts * .93], r.uniform(0, 6, len(fr)), int(dur * SR), float(SR), 0., 1.)
    y = y + .5 * _burst(len(y), 1500, 9000, .006, r) * bright; return fade(y * .12, .0006, dur * .3)
def chime(f, dur=1.6, seed=0):
    """manjira / small cymbal pair"""
    r = rng(seed + 77); rt = np.array([1, 1.004, 2.41, 2.43, 3.9, 5.35, 6.9]); y = modal(f * rt, np.array([1, .8, .5, .4, .3, .2, .12]), np.array([1, .9, .6, .55, .4, .25, .15]) * dur, r.uniform(0, 6, 7), int(dur * SR), float(SR), 0., 1.); return fade(y * .12, .0006, .2)
def ghungroo(dur=.35, seed=0, dens=26):
    r = rng(seed + 300); n = int(dur * SR); y = np.zeros(n)
    for _ in range(dens):
        i = int(min(r.exponential(.045), dur * .8) * SR); f = r.uniform(3800, 9500); m = min(n - i, 3800); y[i:i + m] += r.uniform(.3, 1) * np.sin(TAU * f * np.arange(m) / SR) * np.exp(-np.arange(m) / (SR * r.uniform(.006, .022)))
    return fade(y * .1, .0005, .04)
def one(path, rate=1.0, g=1.0, dur=None, f=.05):
    """CC0 one-shot, stereo, peak-normalised"""
    x = load(path); x = x / np.abs(x).max()
    if dur: x = x[:, :int(dur * SR * rate)]
    if rate != 1: n = int(x.shape[1] / rate) - 4; x = np.stack([play_curve(np.ascontiguousarray(c), np.full(n, float(rate)), -1., -1., 1.) for c in x])
    return fade(x * g, .0005, f)
def jal(f, dur=1.6, seed=0):
    """jal tarang: a struck water bowl, whose pitch sinks a little as the water moves"""
    r = rng(seed + 400); y = modal(f * np.array([1, 1.003, 2.72, 5.1, 8.2]), np.array([1, .6, .35, .14, .05]), np.array([1, .9, .5, .25, .1]) * dur, r.uniform(0, 6, 5), int(dur * SR), float(SR), .012, .09); return fade((y + .25 * _burst(len(y), 1800, 7000, .003, r)) * .14, .0006, .3)
def drop(seed=0):
    """one water drop falling into the pool"""
    r = rng(seed + 500); n = int(.35 * SR); t = np.arange(n) / SR; f = r.uniform(700, 1500) * (1 + 1.1 * np.clip(t / .05, 0, 1) ** 2); return fade(np.sin(TAU * np.cumsum(f) / SR) * np.exp(-t / .035) * .2, .001, .1)
def bellows(dur, seed=0):
    """leather bellows breathing into coals"""
    n = int(dur * SR); t = np.arange(n) / n; r = rng(seed + 600); z = r.standard_normal((2, n)); e = np.where(t < .45, np.maximum(np.sin(np.pi * t / .45), 0) ** 1.5, .55 * np.sin(np.pi * np.clip((t - .5) / .5, 0, 1)) ** 2); f = 260 + 900 * np.where(t < .45, np.sin(np.pi * t / .45), .3)
    return np.stack([svf_bp(q, f * (1 + .1 * drift(n, 4, r)), .8, SR) for q in z]) * e * .25
def didg(dur, f=SA / 2, which=2):
    """a long low breath (VCSL didgeridoo, CC0) retuned to Sa: the voice inside Vritra"""
    x = load('VCSL/Aerophones/Lip Aerophones/Didgeridoo/Didgeridoo1_Sus%d_Main.wav' % which); q = f / {2: 69.2, 3: 68.1, 8: 71.2}[which]; n = int(dur * SR); L = x.shape[1]; return fade(np.stack([play_curve(np.ascontiguousarray(c), np.full(n, q), .2 * L, .85 * L, .2 * SR) for c in x]) / np.abs(x).max() * .3, .4, .8)
