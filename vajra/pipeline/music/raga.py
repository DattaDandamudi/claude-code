"""Ragas, shruti, a small notation for melodies, and the pitch curves (meend, kan, andolan, gamak, murki) that make them raga and not scale.

Notation, one token per note, whitespace separated, '|' ignored:
  [(k)] [.]SWARA['] [orn...] [:matras] [@vel]      '.n' mandra (low), "S'" taar (high), '..d' ati-mandra; '-' rest
  swaras  S r R g G m M P d D n N   (capitals shuddha / tivra ma, lower case komal)
  orn     /  long meend out of the previous note     ~  andolan (slow swing)     ^  gamak     *  gentle vibrato     %  murki     >  new attack
  (x)     kan: a grace note x leans into the note"""
import re, numpy as np
from dsp import SR, drift, rng
SA = 146.8323839587038   # D3. One tonic for the whole game, so every cue can cross-fade into every other.
CENTS = dict(S=0, r=112, R=204, g=316, G=386, m=498, M=590, P=702, d=814, D=884, n=1018, N=1088)
ORDER = 'SrRgGmMPdDnN'
RAGA = {
    'marwa':    dict(scale='SrGMDN', cents=dict(r=112, D=890), vadi='r', samvadi='D', strong='rD', andolan={}, never=['P', 'm']),
    'puriya':   dict(scale='SrGMDN', cents=dict(r=106, D=884), vadi='G', samvadi='N', strong='GN', andolan={}, never=['P', 'm']),
    'darbari':  dict(scale='SRgmPdn', cents=dict(g=288, d=786, n=996), vadi='R', samvadi='P', strong='RPgd', andolan=dict(g=(-55, 105, 1.75), d=(-45, 95, 1.9)), never=['G', 'N', 'D', 'r', 'M']),
    'malkauns': dict(scale='Sgmdn', cents=dict(g=294, d=792, n=996), vadi='m', samvadi='S', strong='mS', andolan=dict(g=(0, 60, 2.2), d=(0, 60, 2.2)), never=['R', 'P', 'r', 'G', 'D', 'N', 'M']),
    'bhairav':  dict(scale='SrGmPdN', cents=dict(r=92, d=794), vadi='d', samvadi='r', strong='dr', andolan=dict(r=(-10, 85, 2.3), d=(-10, 85, 2.4)), never=['R', 'g', 'M', 'D', 'n']),
    'megh':     dict(scale='SRmPn', cents=dict(n=996), vadi='S', samvadi='P', strong='SPR', andolan={}, gamak=dict(R=('m', 4.2)), never=['g', 'G', 'd', 'D', 'N', 'r', 'M']),
    'miyan':    dict(scale='SRgmPDnN', cents=dict(g=300, n=996, D=884), vadi='m', samvadi='S', strong='mSRP', andolan=dict(g=(-40, 110, 2.0)), gamak=dict(R=('m', 4.2)), never=['G', 'd', 'r', 'M']),
}
RX = re.compile(r"^(?:\((?P<kan>\.*[SrRgGmMPdDnN]'*)\))?(?P<lo>\.*)(?P<s>[SrRgGmMPdDnN\-])(?P<hi>'*)(?P<orn>[/~^*%>]*)(?::(?P<d>[\d./]+))?(?:@(?P<v>[\d.]+))?$")
def cents(tok, raga):
    m = re.match(r"(\.*)([SrRgGmMPdDnN])('*)", tok); return {**CENTS, **RAGA[raga]['cents']}[m[2]] + 1200 * (len(m[3]) - len(m[1]))
def hz(tok, raga, octave=0): return SA * 2 ** (cents(tok, raga) / 1200 + octave)
def chord(toks, raga, octave=0): return [hz(t, raga, octave) for t in toks.split()]
def parse(text, raga, vel=.75):
    out = []; t = 0.
    for w in text.replace('|', ' ').split():
        m = RX.match(w); assert m, 'bad token ' + w; d = eval(m['d']) if m['d'] else 1.
        if m['s'] != '-':
            assert m['s'] in RAGA[raga]['scale'], f"{m['s']} is not in {raga}: {w}"
            out.append(dict(t=t, d=d, s=m['s'], c=cents(m['lo'] + m['s'] + m['hi'], raga), orn=m['orn'], kan=cents(m['kan'], raga) if m['kan'] else None, v=float(m['v']) if m['v'] else vel))
        t += d
    return out, t
def histogram(notes):
    h = {}
    for n in notes: h[n['s']] = h.get(n['s'], 0) + n['d']
    T = sum(h.values()) or 1; return {k: h[k] / T for k in ORDER if k in h}
def _nbr(c, raga, up=True):
    sc = sorted({({**CENTS, **RAGA[raga]['cents']}[s] + 1200 * o) for s in RAGA[raga]['scale'] for o in (-3, -2, -1, 0, 1, 2, 3)}); 
    return min(x for x in sc if x > c + 20) if up else max(x for x in sc if x < c - 20)
def phrases(notes, gap=.02):
    out = []; cur = []
    for n in notes:
        if cur and n['t'] > cur[-1]['t'] + cur[-1]['d'] + gap: out.append(cur); cur = []
        cur.append(n)
    return out + ([cur] if cur else [])
def smooth(x): x = np.clip(x, 0, 1); return x * x * x * (x * (6 * x - 15) + 10)
def curve(ph, matra, raga, tail=.4, glide=.06, seed=0, sway=4., octave=0, plucked=False):
    """pitch (Hz) per sample for one phrase, starting at its first note. Returns f, events [(time s, dur s, vel, attacked)]"""
    r = rng(seed); t0 = ph[0]['t']; T = (ph[-1]['t'] + ph[-1]['d'] - t0) * matra + tail; n = int(T * SR); t = np.arange(n) / SR; R = RAGA[raga]
    pts = []; ev = []
    for i, q in enumerate(ph):
        a = (q['t'] - t0) * matra; d = q['d'] * matra; o = q['orn']; prev = ph[i - 1] if i else None
        if q['kan'] is not None:
            k = min(.085, d * .22); pts.append((a, q['kan'], glide * .55)); pts.append((a + k, q['c'], min(.07, k)))
        elif '%' in o:
            k = min(.062, d * .14); up, dn = _nbr(q['c'], raga), _nbr(q['c'], raga, False)
            for j, c in enumerate((up, q['c'], dn, q['c'])): pts.append((a + j * k, c, k * .75))
        elif '/' in o and prev: g = min(prev['d'] * matra * .62, .62); pts.append((a + g * .18, q['c'], g))
        else: pts.append((a, q['c'], glide if prev else .001))
        ev.append((a, d, q['v'], (not i) or ('>' in o) or (plucked and '/' not in o)))
    c = np.full(n, pts[0][1], float); last = pts[0][1]
    for (a, x, g) in pts[1:]:
        c += (x - last) * smooth((t - (a - g * .6)) / g); last = x
    if ph[0]['kan'] is None and not plucked: c -= 45 * np.exp(-t / .045)          # the breath or bow scoops into a phrase
    for i, q in enumerate(ph):
        a = (q['t'] - t0) * matra; d = q['d'] * matra; o = q['orn']; end = a + d + (tail if i == len(ph) - 1 else 0); u = t - a; gate = smooth(u / max(.05, min(.3, d * .25))) * (1 - smooth((t - end + .09) / .09)) * (u > 0) * (t < end)
        if '~' in o:
            lo, hi, rt = R['andolan'].get(q['s'], (-20, 60, 2.0)); rt *= 1 + .05 * r.standard_normal(); w = .5 - .5 * np.cos(2 * np.pi * rt * np.maximum(u - .12, 0)); c += gate * (lo + (hi - lo) * w ** 1.25)
        if '^' in o:
            g = R.get('gamak', {}).get(q['s']); tgt = (cents(g[0], raga) - cents(q['s'], raga)) if g else min(_nbr(q['c'], raga) - q['c'], 200); rt = g[1] if g else 5.6
            w = .5 - .5 * np.cos(2 * np.pi * rt * np.maximum(u, 0)); c += gate * tgt * w ** 1.4 * .92
        if '*' in o or (d > 1.1 and not set(o) & set('~^')):
            c += (16 if '*' in o else 8) * smooth((u - .3) / .5) * (1 - smooth((t - end + .09) / .09)) * (u > 0) * (t < end) * np.sin(2 * np.pi * (5.1 + .25 * r.standard_normal()) * u)
    c += sway * drift(n, 2.2, r) + sway * .35 * drift(n, 14, r)
    return SA * 2 ** (c / 1200 + octave), ev
