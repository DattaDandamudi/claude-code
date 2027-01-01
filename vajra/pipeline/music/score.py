"""Cue builder: a sample-exact bar grid, stems with reverb sends, loops folded so that every tail wraps onto the next pass, one shared master gain for all stems of a cue."""
import numpy as np, os, tempfile, glob
from dsp import *
from dsp import _smooth_gain
from instruments import *
import raga as RG
from raga import parse, phrases, histogram, RAGA, SA, hz as shz
LU, CEIL = -16.0, -1.35      # integrated loudness target; limiter ceiling (leaves room for codec overshoot under -1 dBTP)
REMASTER = False             # build.py --remaster: reuse the stems rendered last time (after reverb) and redo only balance, EQ, dynamics
RAW = os.environ.get('VAJRA_MUSIC_TMP', os.path.join(tempfile.gettempdir(), 'vajra-music', 'wav')) + '/raw'
_ir = {}
def ir(k):
    if k not in _ir: _ir[k] = ir_space(k, 7)
    return _ir[k]

FC = 1000 * 2 ** (np.arange(-16, 14) / 3.); TF = [25, 31, 63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000, 24000]; TG = [-26, -18, -4, -1, -1, -3, -6, -10.5, -15.5, -22, -34, -50]
def tone(mix, n, amount=.65, lim=6.0, tilt=0., loop=True):
    """mastering equaliser: a broad zero-phase curve that carries the mix part of the way to a film-score spectrum. Returns gain per rfft bin of an n-point signal"""
    f, P = ss.welch(mix, SR, nperseg=16384, axis=-1); P = P.mean(0); r = np.array([10 * np.log10(P[(f >= c * 2 ** (-1 / 6)) & (f < c * 2 ** (1 / 6))].sum() + 1e-14) for c in FC]); t = np.interp(np.log(FC), np.log(TF), TG); w = (FC > 60) & (FC < 6000); d = t - r; d -= d[w].mean()
    d = np.convolve(np.pad(d, 2, 'edge'), [.12, .23, .3, .23, .12], 'valid'); d = np.clip(d * amount, -lim, lim) + tilt * np.log2(FC / 1000); fr = np.fft.rfftfreq(n, 1 / SR); g = 10 ** (np.interp(np.log(np.maximum(fr, 1)), np.log(FC), d) / 20); return g / (1 + (18 / np.maximum(fr, .1)) ** 6) ** .5, [(int(c), round(float(x), 1)) for c, x in zip(FC, d)][1::3]
def zero(x, H): return np.fft.irfft(np.fft.rfft(x) * H, x.shape[-1])

class Cue:
    def __init__(s, id, raga, matra, per_bar, bars, loop=True, tail=0., space='hall', seed=1, title=''):
        s.id, s.raga, s.m, s.pb, s.bars, s.loop, s.space, s.title = id, raga, matra, per_bar, bars, loop, space, title; s.bar = matra * per_bar; s.len = s.bar * bars; s.n = int(round(s.len * SR)); s.N = s.n + int((tail if not loop else 14.) * SR); s.tail = tail
        assert abs(s.len * 300 - round(s.len * 300)) < 1e-6, 'loop must be whole at 44.1k and 48k'
        s.st = {}; s.r = rng(seed); s.seed = seed; s.hist = {}; s.leads = []; s.auto = {}; s.rub = .012
    def stem(s, k):
        if k not in s.st: s.st[k] = {}
        return s.st[k]
    def put(s, k, y, t, g=0., sends=None, pan=None):
        """add mono or stereo audio at t seconds. sends: {space: dB}"""
        if REMASTER: return
        y = np.asarray(y); y = st(y, pan or 0.) if y.ndim == 1 else (y * np.array([[np.cos((pan + 1) * np.pi / 4)], [np.sin((pan + 1) * np.pi / 4)]]) * 1.414 if pan else y); i = int(round(t * SR)); 
        if s.loop: i %= s.n
        if i < 0: y = y[:, -i:]; i = 0
        for b, d in [('dry', 0.)] + list((sends if sends is not None else {s.space: -12.}).items()):
            B = s.stem(k).setdefault(b, np.zeros((2, s.N), np.float32)); p = i; z = y * db(g + d)
            while z.shape[1]:                                   # long tails keep folding round the loop
                m = min(z.shape[1], s.N - p); B[:, p:p + m] += z[:, :m]; z = z[:, m:] if s.loop else z[:, :0]; p = (p + m) % s.n if s.loop else 0
    # ---- writing helpers; times in matras
    def lead(s, k, fn, text, at=0., g=0., sends=None, pan=0., raga=None, hist=True, rub=None, **kw):
        rub = rub or s.rub; rg = raga or s.raga; notes, T = parse(text, rg); r = rng(s.seed * 77 + int(at * 10) + len(text)); nt = [dict(q) for q in notes]
        for i, q in enumerate(nt):                              # a player, not a grid: small timing freedom inside phrases, weight on long and strong swaras
            dv = .06 * (q['d'] >= 1.5) + .05 * (q['s'] in RAGA[rg]['strong']) - .05 * (q['d'] < .75) + r.normal(0, .035); q['v'] = float(np.clip(q['v'] + dv, .4, 1))
            if i and abs(nt[i - 1]['t'] + nt[i - 1]['d'] - q['t']) < 1e-6:
                e = float(np.clip(r.normal(.004, rub), -2.2 * rub, 2.5 * rub)) / s.m; e = np.clip(e, -.2 * nt[i - 1]['d'], .2 * q['d']); nt[i - 1]['d'] = round(nt[i - 1]['d'] + e, 5); q['t'] = round(q['t'] + e, 5); q['d'] = round(q['d'] - e, 5)
        for j, ph in enumerate([] if REMASTER else phrases(nt)):
            y = fn(ph, s.m, rg, seed=s.seed * 1000 + int(at * 10) + j * 17, **kw); s.put(k, y, (at + ph[0]['t']) * s.m, g, sends, pan)
        if hist:
            s.leads.append((rg, fn.__name__, at, T, text))
            for n in notes: h = s.hist.setdefault(rg, {}); h[n['s']] = h.get(n['s'], 0) + n['d']
        return T
    def chikari(s, k, at, g=-14., pan=.25, sends=None, pat=(0, .5, .75)):
        """the high drone strings of a sarod or veena, struck in the silences"""
        for i, d in enumerate(pat):
            for f in (SA * 2, SA * 4): s.put(k, string(f * 2 ** (s.r.normal(0, 2) / 1200), 2., ((0, .7 + .1 * i, .12),), amp=.04, width=.006, t60lo=2.2, t60hi=.9, bw=.02, bh=.001, k=.1) * 5, (at + d) * s.m + s.r.normal(0, .004), g - (3 if f > SA * 3 else 0), sends, pan)
    def line(s, k, sect, text, at=0., g=0., sends=None, pan=0., octave=0, vel=.7, a=.12, rel=.3, over=.1, raga=None):
        """an orchestral section plays a melody, legato by overlap"""
        notes, T = parse(text, raga or s.raga, vel)
        for n in [] if REMASTER else notes:
            f = SA * 2 ** (n['c'] / 1200 + octave); s.put(k, orc(sect).note(f, n['d'] * s.m + over, n['v'], a, rel), (at + n['t']) * s.m, g, sends, pan)
        h = s.hist.setdefault('orch:' + (raga or s.raga), {})
        for n in notes: h[n['s']] = h.get(n['s'], 0) + n['d']
        return T
    def pad(s, k, sect, toks, at, dur, g=0., sends=None, pan=0., octave=0, vel=.5, a=.8, rel=1.2, raga=None):
        for t in [] if REMASTER else toks.split(): s.put(k, orc(sect).note(shz(t, raga or s.raga, octave), dur * s.m, vel, a, rel), at * s.m, g, sends, pan)
    def sing(s, k, toks, at, dur, g=0., sends=None, octave=0, vel=.6, kind='ahh', a=.5, rel=1.2, raga=None):
        for t in [] if REMASTER else toks.split(): s.put(k, choir(shz(t, raga or s.raga, octave), dur * s.m, vel, kind, a, rel) * .5, at * s.m, g, sends)
    def swell(s, k, sect, toks, at, dur, g=0., sends=None, pan=0., octave=0, lo=-18., peak=.85, raga=None):
        """crescendo into a downbeat"""
        for t in [] if REMASTER else toks.split():
            y = orc(sect).note(shz(t, raga or s.raga, octave), dur * s.m, .9, .05, .25); x = np.arange(y.shape[1]) / (dur * s.m * SR); y = y * 10 ** (np.interp(x, [0, peak, 1, 1.2], [lo, 0, 0, -6]) / 20); s.put(k, y, at * s.m, g, sends, pan)
    def ost(s, k, sect, text, at=0., unit=.5, reps=1, g=0., sends=None, pan=0., octave=0, vel=.65, acc=(0,), raga=None, dur=.2):
        """short-note ostinato; text tokens last `unit` matras, '.' rests, '!' accents"""
        toks = text.replace('|', ' ').split(); L = len(toks) * unit; u_ = unit * s.m; dur = min(dur, .75 * u_); rl = min(.16, .7 * u_)          # short enough that each bow stroke is heard
        for r_ in range(0 if REMASTER else reps):
            for i, t in enumerate(toks):
                if t == '.': continue
                ac = t.endswith('!'); t = t.rstrip('!'); v = min(1, vel * (1.3 if ac else 1) * s.r.uniform(.88, 1.06)); f = shz(t, raga or s.raga, octave); s.put(k, orc(sect).note(f, dur, v, .002, rl), (at + r_ * L + i * unit) * s.m + s.r.normal(0, .003), g + (4 if ac else -.5), sends, pan)
        return L * reps
    def drum(s, k, bank, text, at=0., unit=.5, reps=1, g=0., sends=None, pan=0., hum=.0025, spread=0.):
        """bols on a grid. '.' rest, '!' accent, '?' ghost"""
        toks = text.replace('|', ' ').split()
        for r_ in range(0 if REMASTER else reps):
            for i, t in enumerate(toks):
                if t == '.': continue
                d = 3.5 if t[-1] == '!' else -7. if t[-1] == '?' else 0.; b = t.rstrip('!?'); v = bank[b] if isinstance(bank, dict) else bank; y = v[int(s.r.integers(len(v)))]
                s.put(k, y, (at + (r_ * len(toks) + i) * unit) * s.m + s.r.normal(0, hum), g + d + s.r.normal(0, .7), sends, pan + spread * (-1) ** i)
        return len(toks) * unit * reps
    def hit(s, k, y, at, g=0., sends=None, pan=0.): s.put(k, y, at * s.m, g, sends, pan)
    def drone(s, k, first, g=0., sends=None, cycles=None, first2=None, span=None):
        if REMASTER: return
        span = span or s.len; cyc = span / (cycles or round(span / 4.)); s.put(k, tanpura(first, s.raga, span, cyc, s.seed, first2), 0, g, sends)
    def shape(s, k, pts):
        """stem dynamics: [(bar, dB), ...], linear between points"""
        s.auto[k] = pts
    # ---- mixdown
    def render(s, short=None, eqs=None, lu=LU, comp=(-20, 2.0), width=None, verbose=True, stem_gain=None, amount=.65, tilt=0., duck=None):
        """short: {stem: bars} stems written only for that many bars, repeated under the rest"""
        short = short or {}; out = {}; os.makedirs(RAW, exist_ok=True)
        if REMASTER: s.st = {os.path.basename(p).split('.')[1]: {} for p in sorted(glob.glob(f'{RAW}/{s.id}.*.npy'), key=os.path.getmtime)}
        for k, B in s.st.items():
            m = int(round(short.get(k, s.bars) * s.bar * SR)); x = np.load(f'{RAW}/{s.id}.{k}.npy').astype(float) if REMASTER else 0
            for b, z in B.items():
                if s.loop:
                    y = np.zeros((2, m)); 
                    for c in range(0, z.shape[1], m): q = z[:, c:c + m]; y[:, :q.shape[1]] += q
                else: y = z.astype(float)
                if b != 'dry':
                    h = ir(b)
                    if s.loop: 
                        H = np.zeros((2, m)); 
                        for c in range(0, h.shape[1], m): q = h[:, c:c + m]; H[:, :q.shape[1]] += q
                        y = np.fft.irfft(np.fft.rfft(y) * np.fft.rfft(H), m)
                    else: y = ss.oaconvolve(y, h, axes=-1)[:, :y.shape[1]]
                x = x + y
            if not REMASTER: np.save(f'{RAW}/{s.id}.{k}.npy', np.asarray(x, np.float32))
            if eqs and k in eqs:
                if s.loop: p = min(m, 2 * SR); x = eq(np.c_[x[:, -p:], x], *eqs[k])[:, p:]
                else: x = eq(x, *eqs[k])
            x = np.asarray(x); S = (x[0] - x[1]) / 2; M_ = (x[0] + x[1]) / 2                       # bass stays in the middle
            if s.loop: fr = np.fft.rfftfreq(m, 1 / SR); S = zero(S, 1 / (1 + (115 / np.maximum(fr, .1)) ** 4) ** .5)
            else: S = eq(S, ('hp', 115))
            out[k] = np.stack([M_ + S, M_ - S]) * db((stem_gain or {}).get(k, 0))
            if k in s.auto: q = np.array(s.auto[k], float); out[k] = out[k] * db(np.interp(np.arange(out[k].shape[1]) / SR / s.bar, q[:, 0], q[:, 1]))
        if duck and 'drums' in out:                                                         # pitched layers step back under each drum stroke
            d = out['drums']; m = d.shape[1]; e = np.tile(np.abs(eq(d, ('hp', 45), ('lp', 5000))).max(0), 2); e = _smooth_gain(-e, 1 - np.exp(-1 / (.002 * SR)), 1 - np.exp(-1 / (.11 * SR)))[m:]; e = np.clip(-e / np.percentile(-e, 97), 0, 1); g = db(-duck * e)
            for k in out:
                if k != 'drums': out[k] = out[k] * (np.tile(g, out[k].shape[1] // m) if out[k].shape[1] >= m else g[:out[k].shape[1]])
        n = s.n if s.loop else s.N; full = {k: np.tile(x, (1, n // x.shape[1])) if s.loop else x for k, x in out.items()}; mix = sum(full.values()); wrap = (lambda v: np.tile(v, 3)) if s.loop else (lambda v: v); cut = (lambda v: v[n:2 * n]) if s.loop else (lambda v: v)
        _, s.eq = tone(mix, 1024, amount, tilt=tilt); mix0 = mix
        for k in out: z = out[k] if s.loop else np.pad(out[k], ((0, 0), (0, 48000))); out[k] = zero(z, tone(mix0, z.shape[1], amount, tilt=tilt)[0])[:, :out[k].shape[1]]
        full = {k: np.tile(x, (1, n // x.shape[1])) if s.loop else x for k, x in out.items()}; mix = sum(full.values())
        # the gain curve must have the period of the shortest stem for its file to loop: use the most compressed pass
        g0 = db(-20 - lufs(mix)); G = cut(comp_gain(wrap(mix) * g0, *comp)) * g0; 
        for _ in range(3): G = G * db(lu - lufs(mix * G)); L = limiter_gain(wrap(mix) * np.tile(G, 3) if s.loop else mix * G, db(CEIL)); G = G * cut(L)
        res = {}
        for k, x in out.items():
            m = x.shape[1]; res[k] = x * G[:n].reshape(n // m, m).mean(0) if s.loop else x * G
        if s.loop: mix2 = sum(np.tile(x, (1, n // x.shape[1])) for x in res.values())
        else: mix2 = sum(res.values())
        tp = true_peak(mix2); 
        if tp > db(-1.15): 
            f = db(-1.2) / tp; res = {k: x * f for k, x in res.items()}; mix2 = mix2 * f
        if not s.loop:
            e = np.abs(mix2).max(0); w = np.where(e > db(-62))[0]; e1 = min(mix2.shape[1], w[-1] + 2400); res = {k: fade(x[:, :e1], .0005, .25) for k, x in res.items()}; mix2 = fade(mix2[:, :e1], .0005, .25)
        s.out, s.mix = res, mix2; return res, mix2
