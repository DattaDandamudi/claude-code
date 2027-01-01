"""The recipe book's binding: @sound registers a recipe, H() deals hits out of a recording, small synthesis blocks shared by several recipes."""
from dsp import *
import dsp
SOUNDS = {}
def sound(id, n=1, *base, **kw):
    """n variants of fn(i). bank, lufs, pk; hit: must speak within 8 ms; loop: seconds of a seamless loop (fn returns more); ch. The rest goes to the runtime: bus ref max rv gv pri lim cool rvb cap occ sp dop"""
    d = dict(bank='core', lufs=-18., pk=-2., hit=False, loop=None, ch=1, lo=25, dur=None)
    for q in base: d.update(q)
    d.update(kw); m = {k: v for k, v in d.items() if k not in ('bank', 'lufs', 'pk', 'hit', 'loop', 'ch', 'lo', 'dur')}
    def deco(fn): SOUNDS[id] = dict(id=id, n=n, **{k: d[k] for k in ('bank', 'lufs', 'pk', 'hit', 'loop', 'ch', 'lo', 'dur')}, fn=fn, meta=m); return fn
    return deco
_h = {}
def H(src, n, dur, a=0., b=None, thr=.25, gap=.2, hp_=200, pre=.002, out=.06, best=True):
    """n hits out of a take: the loudest ones, back in playing order"""
    k = (src, n, dur, a, b, thr, gap, hp_)
    if k not in _h:
        x = rec(src, a, b); o = onsets(x, thr, gap, hp_); o = [q for q in o if q[0] + dur * .6 < len(x) / SR]; s = sorted(sorted(o, key=lambda q: -q[1])[:n]) if best else o[:n]
        if not s: raise ValueError(f'no hits in {src} {a} {b}')
        _h[k] = [cut(x, t, dur, pre, out) for t, _ in s]
    return _h[k]
def h(src, i, n, dur, **k): L = H(src, n, dur, **k); return L[i % len(L)]
nrm = lambda x, g=1.: x * (g / (np.abs(x).max() + 1e-9))

def thud(dur=.12, f=110, drop=1.7, t60=.1, body=.5):
    """soft mass meeting ground: a dropping sine and its dull noise"""
    n = N(dur); return sub(dur, f * drop, f, t60, .018) + body * lp(white(n), f * 3.2) * dec(n, t60 * .7, .001) * 3
def tick(dur=.03, lo=1500, hi=7000, t60=.02): n = N(dur); return bp(white(n), lo, hi) * dec(n, t60, .0002) * 3
def dust(dur=.25, rate=900, lo=1800, hi=9000, shape=(.02, 1.5)):
    """falling grains: very short band-passed ticks whose density dies away"""
    n = N(dur); y = np.zeros(n + 400); m = int(rate * dur); t = np.sort(rng.beta(1, 3.5, m)) * dur * .97; g = rng.pareto(2.6, m).clip(0, 8) * .12 + .03
    for a, b in zip(t, g): k = int(rng.uniform(12, 90)); w = rng.standard_normal(k) * np.exp(-np.arange(k) / (k * .22)); i = int(a * SR); y[i:i + k] += w * b * np.exp(-a / dur * 2.2)
    return bp(y, lo, hi)[:n]
def chunks(dur=.6, rate=40, f=(500, 3200), t60=(.008, .04), fall=2.5, q=3):
    """shards and pebbles: many small struck bodies"""
    y = zeros(dur); t = 0.
    while True:
        t += float(rng.exponential(1 / (rate * np.exp(-fall * t / dur))))
        if t >= dur * .93: return y
        f0 = lu(*f); n = N(.07); k = rng.integers(2, 5); y = at(y, modes(np.r_[1., .5 * rng.standard_normal(20), np.zeros(n - 21)], f0 * np.array([1, 1.62, 2.51, 3.44][:k]) * rng.uniform(.94, 1.07, k), lu(*t60) * np.linspace(1, .5, k), 1 / np.arange(1, k + 1)) * lu(.06, 1) * np.exp(-1.6 * t / dur), t)
def bronze(f0, dur=2., t60=1.6, hit_=3500, warp=.0, strike=.0015, detune=.0017, parts=((.5, .6, 1.4), (1, 1, 1), (1.19, .75, .9), (1.5, .55, .7), (2, .9, .62), (2.52, .42, .42), (3.01, .5, .34), (4.1, .38, .24), (5.4, .25, .16), (6.8, .2, .11), (8.2, .14, .08))):
    """cast bronze: hum, prime, tierce, quint, nominal and the upper partials, each a beating pair, woken by a felted or bare blow"""
    n = N(dur); e = np.zeros(n); k = N(strike * 2); e[:k] = np.hanning(k) * (1 + .3 * rng.standard_normal(k)); e = lp(e, hit_, 1); f, t, a = [], [], []
    for r, g, d in parts: r *= 1 + warp * rng.standard_normal(); f += [f0 * r * (1 - detune * rng.uniform(.3, 1)), f0 * r * (1 + detune * rng.uniform(.3, 1))]; t += [t60 * d] * 2; a += [g * rng.uniform(.4, .6) * 30 / k, g * rng.uniform(.4, .6) * 30 / k]
    return modes(e, f, t, a)
def plate(f0, dur=.8, t60=.5, m=22, spread=1.35, hit_=7000, strike=.0006):
    """a sheet or blade: dense inharmonic modes"""
    n = N(dur); e = np.zeros(n); k = max(4, N(strike * 2)); e[:k] = np.hanning(k); e = lp(e, hit_, 1); j = np.arange(1, m + 1); f = f0 * j ** spread * rng.uniform(.96, 1.05, m); return modes(e, f, t60 * (f0 / f) ** .45 * rng.uniform(.7, 1.3, m), rng.uniform(.3, 1, m) / j ** .35 * 30 / k)
def bone(f0=900, dur=.12, t60=.045):
    """dry hollow knock"""
    n = N(dur); e = np.r_[np.hanning(16), np.zeros(n - 16)] + .1 * white(n) * dec(n, .01); return modes(e, f0 * np.array([1, 2.31, 3.9, 5.2, 7.4]) * rng.uniform(.96, 1.05, 5), t60 * np.array([1, .7, .5, .35, .25]), np.array([1, .8, .5, .35, .2]))
def whoosh(dur=.35, f0=400, f1=1800, f2=600, q=1.3, peak_=.5, up=2.2, down=2.4, rough=.25):
    """air parted by something: two swept bands over pink noise"""
    n = N(dur); x = noise(n, -2); f = env(n, [(0, f0), (peak_, f1), (1, f2)], True) * (1 + .1 * lfn(n, 30)); return (svf(x, f, q) + .5 * svf(noise(n, 0), f * 2.3, q * 1.5) + .35 * svf(x, f * .45, 1)) * bump(n, peak_, up, down) * (1 + rough * lfn(n, 45)) * 2.2
def arc(dur=.25, rate=220, lo=900, hi=14000, buzz=100.):
    """electric arc: a broken buzz and random sparks"""
    n = N(dur); t = T(n); p = np.zeros(n); k = rng.integers(0, n, int(rate * dur)); p[k] = rng.standard_normal(len(k)) * rng.pareto(2.2, len(k)).clip(0, 9) * .4; s = bp(p, lo, hi, 1) * 3; g = (np.abs(np.sin(np.pi * buzz * t * (1 + .01 * lfn(n, 20)))) ** 14) * hp(white(n), 1800) * 2.2 * np.clip(.5 + lfn(n, 24), 0, 1.3); return (s + g) * dec(n, dur * 1.3, .0004)
def breath(dur=.4, f=(500, 1500, 2600), peak_=.3, up=1.5, down=1.8, q=3.2, sh=.25, slope=-1.5):
    """air through a mouth"""
    n = N(dur); x = noise(n, slope); w = lfn(n, 5) * .05; return (sum(svf(x, np.full(n, v) * (1 + w), q) / (1 + .5 * j) for j, v in enumerate(f)) + sh * hp(x, 4500)) * bump(n, peak_, up, down) * (1 + .15 * lfn(n, 25)) * 2
def throat(dur, f, vow, rough=.3, noise_=.3, q=7., open_=.55, jitter=.02, shimmer=.12, tilt=3200):
    """a creature's voice: glottis and breath through moving formants. f: pitch curve. vow: list of (F1, F2, F3, F4) keyframes spread over the time"""
    n = N(dur); f = arr(f, n); g = glottis(f, open_, jitter, shimmer, rough); g = lp(g, tilt, 1); a = noise(n, -2) * (.5 + .7 * follow(g, .001, .004) / (np.abs(g).max() + 1e-9) * 2); v = np.array(vow, float); F = [arr(v[:, k], n) if len(v) > 1 else np.full(n, v[0, k]) for k in range(v.shape[1])]; x = g * 1.4 + a * noise_
    return formants(x, [(F[k] * (1 + .03 * lfn(n, 4)), [1, .75, .4, .25, .15][k], q * (1 + .3 * k)) for k in range(len(F))]) + .12 * lp(g, 500)
_t = {}
def top(src, dur, i=0, n=4, a=0., b=None, hp_=120, out=.08):
    """the i-th of the n loudest separate stretches of a take, in playing order"""
    k = (src, dur, n, a, b, hp_)
    if k not in _t:
        x = rec(src, a, b); e = lp(hp(x, hp_) ** 2, 8)[::256]; w = max(1, int(dur * SR / 256)); s = np.convolve(e, np.ones(w), 'valid'); q = []
        for _ in range(n):
            j = int(np.argmax(s)); 
            if s[j] <= 0: break
            q.append(j); s[max(0, j - int(w * .8)):j + int(w * .8)] = -1
        _t[k] = [x[j * 256:j * 256 + N(dur)] for j in sorted(q)]
    return fade(_t[k][i % len(_t[k])], .012, min(out, dur * .4))
def beast(src, dur, r, i=0, n=4, a=0., b=None, lo=45, hi=6000, **k):
    """an animal slowed down: r is the speed; dur is the length after slowing"""
    x = nrm(bp(speed(top(src, dur * r, i, n, a, b, **k), r), lo, hi))[:N(dur)]; return np.pad(x, (0, N(dur) - len(x)))
def boom(dur=2.5, f=34, drop=3.2): n = N(dur); return drive(sub(dur, f * drop, f, dur * .7, .09), 1.8) + .5 * lp(noise(n, -6), 120) * dec(n, dur * .5, .004) * 2
def rumble(dur, f=60, wob_=6): n = N(dur); return lp(noise(n, -5), f, 3) * (1 + .5 * lfn(n, wob_)) * 2.2
def crackle(dur, rate=40, lo=900, hi=7000): return grains(dur, rate, lambda t: tick(u(.004, .018), lo, hi, u(.002, .01)) * lu(.05, 1))
def sweepdown(dur, a, b, q=1.2, slope=-2): n = N(dur); return svf(noise(n, slope), np.geomspace(a, b, n), q) * 2
def grind(dur, f=(180, 900), rate=28, q=5): # stone or horn dragged over stone: stick-slip through fixed bodies
    n = N(dur); ph = np.cumsum(rate * (1 + .5 * lfn(n, 5))) / SR; s = (1 - ph % 1) ** 3; x = noise(n, -1) * s * 1.6; fs = np.geomspace(*f, 6) * rng.uniform(.9, 1.1, 6); return sum(svf(x, np.full(n, v) * (1 + .04 * lfn(n, 3)), q) for v in fs) * (1 + .35 * lfn(n, 7)) * 1.6
def far(x, k=2400, pre=.0): return lp(x, k, 1)
SETS = {}       # bank -> q: kbit/s, on: chapters it is loaded for (absent: always)
SETS.update(core=dict(q=72), foes=dict(q=64), world=dict(q=72), storm=dict(q=56), shushna=dict(q=64, on=[2]), yantra=dict(q=64, on=[3]), vritra=dict(q=64, on=[4]))
ALIAS = {}      # id -> (id it borrows, meta changes): several cues may share one set of takes
def alias(id, of, **meta): ALIAS[id] = (of, meta)
