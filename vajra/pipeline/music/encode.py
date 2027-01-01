"""python encode.py: encodes every rendered stem to MP3, decodes it again to check loop, level and length, and writes assets/audio/music/music.json"""
import os, json, glob, subprocess, sys, numpy as np, soundfile as sf
from dsp import *
from build import TMP, OUT, PRE, POST, SR
# intensity 0..1 at which a layer starts to fade in and is fully in; -1: always on. Explore cues are never driven above 0 by src/audio, so their pulse is on too.
LAYERS = dict(bed=(-1, 0), pulse=(-1, 0), lead=(-1, 0), drums=(-1, 0), orch=(.1, .4), high=(.55, .85), hammer=(-1, 0), rite=(-1, 0), base=(-1, 0), full=(-1, 0))
ALIAS = dict(ch4_explore='ch4_climb', ch4_combat='vritra_p1', ch4_boss='vritra_p1', ch4_sandhya='vritra_p3')   # names the game asks for
ORDER = ['bed', 'drums', 'hammer', 'base', 'full', 'lead', 'orch', 'rite', 'pulse', 'high']
CUES = [('title', 0, 'explore', 0), ('ch1_explore', 1, 'explore', -3), ('ch1_combat', 1, 'combat', 0), ('ch2_explore', 2, 'explore', -3), ('ch2_combat', 2, 'boss', 0), ('ch3_explore', 3, 'explore', -3), ('ch3_combat', 3, 'boss', 0), ('forge', 3, 'scene', -1),
        ('ch4_climb', 4, 'explore', -2), ('vritra_p1', 4, 'boss', 0), ('vritra_p2', 4, 'boss', 0), ('vritra_p3', 4, 'boss', 0), ('release', 4, 'scene', 0), ('credits', 0, 'scene', -1)]
STING = ['st_discovery', 'st_checkpoint', 'st_death', 'st_victory', 'st_perfect_recall', 'st_card1', 'st_card2', 'st_card3', 'st_card4']
RATE = json.load(open(os.path.dirname(os.path.abspath(__file__)) + '/rates.json')) if os.path.exists(os.path.dirname(os.path.abspath(__file__)) + '/rates.json') else {}
TRIM = dict(ch4_climb=-.25, st_perfect_recall=-.25)          # dB, where the codec overshoots the ceiling
def enc(src, dst, kbps, trim=0): subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', src, '-af', f'volume={.42 + trim:.2f}dB', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-abr', '1', '-b:a', f'{kbps}k', '-compression_level', '0', '-joint_stereo', '1', '-cutoff', '16500' if kbps >= 112 else '15500', '-write_xing', '1', '-id3v2_version', '0', dst], check=True)
def dec(p): r = subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-f', 'f32le', '-ac', '2', '-'], check=True, capture_output=True).stdout; return np.frombuffer(r, '<f4').reshape(-1, 2).T.astype(float)
DELAY = 1105                 # samples a decoder that ignores the LAME tag leaves in front
def loop_start(ys, ns, span=480):
    """one loop start for all layers of a cue, within 10 ms of the nominal one, where every decoded layer joins its own end most smoothly, with and without decoder delay. Returns it and the worst jump
    (value and slope, against the 99th percentile of the usual sample-to-sample change there)"""
    worst = np.zeros(2 * span + 1)
    for y, n in zip(ys, ns):
        for d in (0, DELAY):
            p = np.arange(PRE - span, PRE + span + 1) - d; q = p + n; near = np.c_[y[:, p[0] - 2400:p[-1] + 2400], y[:, q[0] - 2400:q[-1] + 2400]]; u1 = np.percentile(np.abs(np.diff(near)).max(0), 99) + 1e-9
            e = lambda i: y[:, i + n] - y[:, i]; c = np.abs(e(p)).max(0) / u1 + .5 * np.abs(e(p) - e(p - 1)).max(0) / u1; worst = np.maximum(worst, c)
    i = int(worst.argmin()); return PRE - span + i, float(worst[i]), float(worst[span])
def main():
    doc = dict(version=1, sampleRate=SR, tonicHz=146.832, pre=PRE / SR, note='Loop points are in samples at sampleRate, *Sec the same in seconds (decodeAudioData resamples: use seconds). Each loop file carries about 0.25 s of wrapped sound before loopStart and after loopEnd, so it loops cleanly even when a decoder keeps the MP3 delay. '
               'Start all layers of a cue at one currentTime, at offset loopStartSec. Layers of one cue may have different lengths, always whole bars. Each layer fades in by intensity from on[0] to on[1]; -1 is always. Change cues on a bar line (barSec): everything shares one Sa (D), so crossfades never clash. layers and stems describe the same files.', cues=[], stingers=[])
    total = 0; names = set()
    for id, ch, kind, gdb in CUES + [(s, 0, 'stinger', 0) for s in STING]:
        mp = f'{TMP}/{id}.json'
        if not os.path.exists(mp): print('missing', id); continue
        M = json.load(open(mp)); ks = sorted(M['stems'], key=ORDER.index); lp = M['loop']; bar = M['matra'] * M['beatsPerBar']; files = {}; Y = {}
        for k in ks:
            f = f'mus_{id}' + ('' if k == 'full' else f'_{k}') + '.mp3'; names.add(f); dst = f'{OUT}/{f}'; kb = RATE.get(f'{id}.{k}', RATE['st' if kind == 'stinger' else k]); src = f'{TMP}/{id}.{k}.wav'; files[k] = f
            if not os.path.exists(dst) or os.path.getmtime(dst) < os.path.getmtime(src) or '--force' in sys.argv: enc(src, dst, kb, TRIM.get(id, 0))
            n = M['stems'][k]['n']; y = Y[k] = dec(dst); w = n + (PRE + POST if lp else 0); assert 0 <= y.shape[1] - w < 1200, (f, y.shape, w); y = Y[k] = y[:, :w]; total += os.path.getsize(dst); print(f'{f:32s} {kb}k {os.path.getsize(dst) / 1024:7.0f} KB peak {float(todb(np.abs(y).max())):6.2f}')
        N = [M['stems'][k]['n'] for k in ks]; p, j, j0 = loop_start([Y[k] for k in ks], N) if lp else (0, 0, 0); lay = []
        for k, n in zip(ks, N): L = dict(id=k, file=files[k], on=list(LAYERS[k]), bars=round(n / SR / bar, 4), len=round(n / SR, 6)); L.update(dict(loopStart=p, loopEnd=p + n, loopStartSec=round(p / SR, 7), loopEndSec=round((p + n) / SR, 7), pre=round(p / SR, 7)) if lp else {}); lay.append(L)
        top = max(N); mix = sum(np.tile(Y[k][:, p:p + n], (1, top // n)) if lp else Y[k] for k, n in zip(ks, N)); tp = float(todb(true_peak(mix)))
        E = dict(id=id, title=M['title'], kind=kind, chapter=ch, file=lay[0]['file'], raga=M['raga'], bpm=round(60 / M['matra'], 3), matra=M['matra'], beatsPerBar=M['beatsPerBar'], barSec=round(bar, 6), bars=M['bars'], len=round(M['len'] if lp else N[0] / SR, 6), loop=lp, gainDb=gdb, gain=round(10 ** (gdb / 20), 4), lufs=round(float(lufs(mix)), 1), truePeakDb=round(tp, 2))
        if lp: E.update(loopStart=p, loopEnd=p + top, pre=round(p / SR, 7))
        if kind == 'stinger': E['tail'] = round(N[0] / SR - M['len'], 3)
        E['layers'] = lay; E['stems'] = {L['id']: {q: L[q] for q in ('file', 'len', 'pre', 'on') if q in L} for L in lay}; (doc['stingers'] if kind == 'stinger' else doc['cues']).append(E)
        print(f'  == {id}: {E["lufs"]} LUFS, true peak {tp:.2f} dB' + (f', loop from {p} jump {j:.2f} (at the nominal point {j0:.2f})' if lp else '') + ('  CHECK' if j > 1 or tp > -1 else ''), flush=True)
    for a, b in ALIAS.items():
        for c in list(doc['cues']):
            if c['id'] == b: doc['cues'].append({**c, 'id': a, 'alias': b})
    json.dump(doc, open(f'{OUT}/music.json', 'w'), indent=1, ensure_ascii=False); stale = [f for f in os.listdir(OUT) if f.startswith('mus_') and f not in names]
    for f in stale: os.remove(f'{OUT}/{f}')
    print('total', round(total / 1e6, 2), 'MB in', len(names), 'files', 'removed ' + str(stale) if stale else '')
if __name__ == '__main__': main()
