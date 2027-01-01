"""Spectrogram and level plots used to judge the score by eye."""
import numpy as np
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
from scipy import signal as ss
from dsp import SR
def spec_ax(ax, x, title='', fmax=12000, nfft=4096, hop=None, log=True, top=None, rng_=85):
    x = np.atleast_2d(x).mean(0); hop = hop or max(256, len(x) // 1600)
    f, t, S = ss.stft(x, SR, 'hann', nfft, nfft - hop, boundary=None, padded=False); S = 20 * np.log10(np.abs(S) + 1e-9); top = S.max() if top is None else top
    ax.pcolormesh(t, f, S, vmin=top - rng_, vmax=top, cmap='magma', rasterized=True, shading='auto')
    if log: ax.set_yscale('log'); ax.set_ylim(30, fmax)
    else: ax.set_ylim(0, fmax)
    ax.set_title(title, fontsize=8, loc='left'); ax.tick_params(labelsize=6)
def specs(items, out, cols=2, **kw):
    n = len(items); rows = (n + cols - 1) // cols; fig, ax = plt.subplots(rows, cols, figsize=(7.5 * cols, 2.7 * rows), squeeze=False)
    for a in ax.flat[n:]: a.axis('off')
    for a, (name, x) in zip(ax.flat, items): spec_ax(a, x, name, **kw)
    plt.tight_layout(); plt.savefig(out, dpi=75); plt.close()
