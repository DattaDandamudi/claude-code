"""python build.py [cue ...|all] [--remaster]: renders and masters cues into float WAV stems in $VAJRA_MUSIC_TMP. Then: python analyze.py cue ... to look at them, python encode.py to make the MP3s and music.json."""
import sys, os, tempfile, json, time, subprocess, numpy as np, soundfile as sf
from dsp import *
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.abspath(HERE + '/../../assets/audio/music'); TMP = os.environ.get('VAJRA_MUSIC_TMP', os.path.join(tempfile.gettempdir(), 'vajra-music', 'wav')); os.makedirs(TMP, exist_ok=True); os.makedirs(OUT, exist_ok=True)
PRE = POST = 12000      # 0.25 s of wrapped audio on both sides of every loop: any decoder delay slides the window over identical sound
def cues():
    import cues_a; r = {k: getattr(cues_a, k) for k in ('title', 'ch1_explore', 'ch1_combat') if hasattr(cues_a, k)}
    for m in ('cues_b', 'cues_c', 'cues_d'):
        try: mod = __import__(m)
        except ModuleNotFoundError as e:
            if m in str(e): continue
            raise
        r.update(mod.CUES)
    return r
def dump(c):
    for k, x in c.out.items(): assert np.isfinite(x).all() and np.abs(x).max() > 1e-4, (c.id, k, 'not finite or silent')
    meta = dict(id=c.id, title=c.title, raga=c.raga, matra=c.m, beatsPerBar=c.pb, bars=c.bars, loop=c.loop, len=c.len, hist=c.hist, leads=c.leads, stems={})
    for k, x in c.out.items():
        p = f'{TMP}/{c.id}.{k}.wav'; y = np.c_[x[:, -PRE:], x, x[:, :POST]] if c.loop else x; sf.write(p, y.T.astype('float32'), SR, subtype='FLOAT'); meta['stems'][k] = dict(n=int(x.shape[1]), lufs=round(float(lufs(x)), 2), peak=round(float(todb(np.abs(x).max())), 2))
    sf.write(f'{TMP}/{c.id}.MIX.wav', c.mix.T.astype('float32'), SR, subtype='FLOAT'); meta['lufs'] = round(float(lufs(c.mix)), 2); meta['tp'] = round(float(todb(true_peak(c.mix))), 2); json.dump(meta, open(f'{TMP}/{c.id}.json', 'w')); return meta
if __name__ == '__main__':
    a = [x for x in sys.argv[1:] if x[0] != '-']; import score; score.REMASTER = '--remaster' in sys.argv; C = cues(); todo = C if a == ['all'] or not a else {k: C[k] for k in a}
    for k, f in todo.items(): t = time.time(); c = f(); m = dump(c); print(k, f"{m['len']:.1f}s", 'LUFS', m['lufs'], 'TP', m['tp'], {q: (round(v['n'] / SR, 1), v['lufs'], v['peak']) for q, v in m['stems'].items()}, f'{time.time() - t:.0f}s', flush=True)
