"""python analyze.py cue ... : numbers and a picture for each rendered cue (what ears would be asked, in figures).
Long-term third-octave spectrum against a film-score target band, loudness over time, stereo correlation, crest, loop seam, lead audibility over its bed."""
import sys, os, tempfile, json, glob, numpy as np, soundfile as sf
from dsp import *
from plots import spec_ax, plt
TMP = os.environ.get('VAJRA_MUSIC_TMP', os.path.join(tempfile.gettempdir(), 'vajra-music', 'wav')); PRE = 12000
FC = 1000 * 2 ** (np.arange(-15, 13) / 3.)
TF = [25, 31, 63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000]; HI = [-16, -11, 0, 2.5, 2, .5, -2.5, -6, -10, -16, -27]; LO = [-34, -26, -11, -5, -4, -6, -10, -15.5, -21, -29, -46]
def ltas(x):
    m = np.atleast_2d(x); f, P = ss.welch(m, SR, nperseg=16384, axis=-1); P = P.mean(0); return np.array([10 * np.log10(P[(f >= c * 2 ** (-1 / 6)) & (f < c * 2 ** (1 / 6))].sum() + 1e-14) for c in FC])
def corr(x): a, b = x; return float((a * b).sum() / np.sqrt((a ** 2).sum() * (b ** 2).sum() + 1e-12))
def seam(x):
    """jump at the loop point against the usual sample-to-sample steps near it, in first and second difference"""
    y = np.c_[x[:, -4800:], x[:, :4800]]; d = np.abs(np.diff(y, 2, axis=-1)).max(0); return float(d[4797:4801].max() / (np.percentile(d, 99) + 1e-12))
def raga_check(x, raga):
    """tracks the sung or played pitch in the audio itself and folds it onto swaras relative to Sa: what is really heard, glides included"""
    from raga import CENTS, RAGA, SA, ORDER
    m = eq(x.mean(0), ('hp', 110), ('lp4', 2500)); t, f, r = yin(m, 65, 1300, hop=960, thr=.12); ok = (f > 0) & (r > .08 * np.percentile(r, 98)); c = 1200 * np.log2(np.maximum(f, 1) / SA); still = np.r_[False, np.abs(np.diff(c)) < 14] & np.r_[np.abs(np.diff(c)) < 14, False]; c = c[ok & still] % 1200
    tb = {**CENTS, **RAGA[raga]['cents']}; 
    if not len(c): return {}, 0, 0
    nm = list(ORDER); d = np.array([[min(abs(q - tb[k]), 1200 - abs(q - tb[k])) for k in nm] for q in c]); j = d.argmin(1); h = {k: round(100 * float((j == i).mean()), 1) for i, k in enumerate(nm)}; al = np.array([k in RAGA[raga]['scale'] for k in nm]); inn = float(al[j].mean()) * 100; off = np.median(d.min(1)[al[j]]); return {k: v for k, v in h.items() if v > .4}, round(inn, 1), round(float(off), 1)
def masking(lead, bed):
    """how many third-octave bands between 200 Hz and 6 kHz the lead wins by 3 dB or more, median over the time it is playing, and its best margin"""
    n = min(lead.shape[1], bed.shape[1]); fs, t, A = ss.stft(lead.mean(0)[:n], SR, nperseg=8192, noverlap=4096); _, _, B = ss.stft(bed.mean(0)[:n], SR, nperseg=8192, noverlap=4096); b = [(fs >= c * 2 ** (-1 / 6)) & (fs < c * 2 ** (1 / 6)) for c in FC if 200 <= c <= 6000]; a_, b_ = (np.array([10 * np.log10((np.abs(Z) ** 2)[q].sum(0) + 1e-12) for q in b]) for Z in (A, B)); act = a_.max(0) > a_.max() - 22; return float(np.median((a_ - b_ > 3).sum(0)[act])), round(float(np.median((a_ - b_).max(0)[act])), 1)
if __name__ == '__main__':
    os.makedirs(TMP + '/../png', exist_ok=True)
    for id in [a for a in sys.argv[1:] if a[0] != '-']:
        M = json.load(open(f'{TMP}/{id}.json')); mix = sf.read(f'{TMP}/{id}.MIX.wav')[0].T; st = {}
        for k in M['stems']: y = sf.read(f'{TMP}/{id}.{k}.wav')[0].T; st[k] = y[:, PRE:-PRE] if M['loop'] else y
        n = len(st) + 1; fig = plt.figure(figsize=(17, 2.5 * n + 2.9)); gs = fig.add_gridspec(n + 1, 3, height_ratios=[1] * n + [1.1]); top = None
        for i, (k, x) in enumerate([('MIX', mix)] + list(st.items())): spec_ax(fig.add_subplot(gs[i, :2]), x, f'{id}: {k}  {M["raga"]}', 14000)
        ax = fig.add_subplot(gs[0, 2]); r = ltas(mix); ref = r[(FC > 90) & (FC < 400)].mean(); ax.fill_between(FC, np.interp(np.log(FC), np.log(TF), LO), np.interp(np.log(FC), np.log(TF), HI), color='#cde', label='target'); ax.semilogx(FC, r - ref, 'k', lw=2); 
        for k, x in st.items(): ax.semilogx(FC, ltas(x) - ref, lw=1, label=k)
        ax.set_ylim(-55, 12); ax.grid(alpha=.3); ax.legend(fontsize=7); ax.set_title('third-octave level', fontsize=8)
        over = [(int(f), round(float(a - h), 1)) for f, a, h in zip(FC, r - ref, np.interp(np.log(FC), np.log(TF), HI)) if a > h]; under = [(int(f), round(float(a - h), 1)) for f, a, h in zip(FC, r - ref, np.interp(np.log(FC), np.log(TF), LO)) if a < h]
        bx = fig.add_subplot(gs[n, :2])
        for k, x in [('MIX', mix)] + list(st.items()): l = lufs(x, False, 1.0 if x.shape[1] > SR * 1.2 else .4); bx.plot(np.arange(len(l)) * .25 + .5, l, lw=2 if k == 'MIX' else 1, label=k)
        bx.set_ylim(-50, -8); bx.grid(alpha=.3); bx.legend(fontsize=7, ncol=6); bx.set_title('loudness, 1 s (LUFS)', fontsize=8)
        cx = fig.add_subplot(gs[1, 2]); e = np.abs(mix).max(0); m = len(e) // 800; cx.plot(np.linspace(0, len(e) / SR, m), e[:m * 800].reshape(m, 800).max(1), lw=.5); cx.set_title('peaks', fontsize=8)
        cs = [round(corr(eq(mix, ('hp4', a), ('lp4', b))), 2) for a, b in ((30, 150), (150, 1000), (1000, 8000))]; l = lufs(mix, False, 3.0) if mix.shape[1] > 3.2 * SR else lufs(mix, False); l = l[l > -60]; crest = todb(np.abs(mix).max()) - todb(np.sqrt((mix ** 2).mean()))
        P = np.abs(np.fft.rfft(mix.mean(0))) ** 2; fr = np.fft.rfftfreq(mix.shape[1], 1 / SR)
        print(f"{id:14s} {M['len']:6.1f}s LUFS {M['lufs']:6.2f} TP {M['tp']:5.2f} crest {crest:4.1f} LRA~ {np.percentile(l, 95) - np.percentile(l, 10):4.1f} corr lo/mid/hi {cs} centroid {(np.sqrt(P) * fr).sum() / np.sqrt(P).sum():5.0f}", 'seam ' + str({k: round(seam(x), 2) for k, x in st.items()}) if M['loop'] else '', 'over', over, 'under', under, {k: v['lufs'] for k, v in M['stems'].items()})
        n_ = mix.shape[1]; full = {k: np.tile(x, (1, n_ // x.shape[1])) if M['loop'] else x for k, x in st.items()}
        if 'lead' in st: h, inn, off = raga_check(st['lead'], M['raga']); nb, mg = masking(full['lead'], sum(v for k, v in full.items() if k != 'lead')); print('     heard pitch', h, f'in raga {inn}% median error {off} cents | lead wins {nb:.0f} bands, best margin {mg} dB')
        if 'drums' in st: nb, mg = masking(full['drums'], sum(v for k, v in full.items() if k != 'drums')); d = np.abs(eq(st['drums'], ('hp', 1500))).max(0); print('     drums win', nb, 'bands, best margin', mg, 'dB')
        for h in ('hist',):
            for rg, d in M[h].items(): T = sum(d.values()); print('    ', rg, ' '.join(f'{s}:{d[s] / T * 100:.0f}%' for s in 'SrRgGmMPdDnN' if s in d))
        plt.tight_layout(); plt.savefig(f'{TMP}/../png/{id}.png', dpi=62); plt.close()
