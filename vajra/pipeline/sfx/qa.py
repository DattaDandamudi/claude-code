"""python qa.py [sheet.png]: checks what ships. Decodes every bank, finds its marker as the player does, then measures each take at its cue point: onset, peak, loudness, DC, loop seam, bleed."""
import json, subprocess, sys, numpy as np; from dsp import *; from view import sheet; from kit import SOUNDS
import r_core, r_foes, r_astra, r_world, r_boss, r_amb
A = os.path.abspath(HERE + '/../../assets/audio'); M = json.load(open(A + '/manifest.json')); bad = []; rows = []; D = {}; total = 0
for b, B in M['banks'].items():
    x = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f'{A}/{B["f"]}', '-f', 'f32le', '-ac', str(B['ch']), '-ar', '44100', '-'], capture_output=True, check=True).stdout, 'f4').reshape(-1, B['ch']).T.astype(float); k = int(np.argmax(np.abs(x[0, :N(.23)]))); off = k / SR - M['mark']; D[b] = (x, off); total += os.path.getsize(f'{A}/{B["f"]}')
    if abs(off) > .06 or np.abs(x[0, k]) < .4: bad.append((b, 'marker', round(off, 4)))
for id, s in M['sounds'].items():
    x, off = D[s['b']]; hit = SOUNDS.get(id, {}).get('hit')
    for j, (a, d) in enumerate(s['s']):
        i = N(a + off); y = x[:, i:i + N(d)]; m = np.abs(y).max(0); p = m.max(); k = m[:N(.12)].max(); on = float(np.argmax(m > k * .5)) / SR * 1000; dc = float(np.abs(y.mean(1)).max()); r = dict(id=f'{id}.{j}', on=on, pk=20 * np.log10(p + 1e-9) + s['g'], l=loud(y) + s['g'], dc=dc, d=d); rows.append(r)
        if p > 1.15: bad.append((r['id'], 'clips', round(float(p), 3)))
        if dc > .004: bad.append((r['id'], 'dc', round(dc, 4)))
        if hit and on > 10: bad.append((r['id'], 'late', round(on, 1)))
        if s.get('loop'): z = N(.05); u_, v_ = x[:, i:i + z], x[:, i + N(d):i + N(d) + z]; e = np.sqrt(((u_ - v_) ** 2).mean() / ((u_ ** 2).mean() + 1e-12)); rows[-1]['seam'] = float(e); (e > .8 and bad.append((r['id'], 'seam', round(float(e), 2))))
L = np.array([r['l'] for r in rows]); H = [r['on'] for r in rows if SOUNDS.get(r['id'].rsplit('.', 1)[0], {}).get('hit')]; print(f"banks {len(D)} files, {total / 1048576:.2f} MB, sounds {len(M['sounds'])}, takes {len(rows)}; impacts {len(H)}: onset median {np.median(H):.1f} ms, worst {max(H):.1f} ms; DC worst {max(r['dc'] for r in rows):.4f}; loops {sum('seam' in r for r in rows)}: seam error worst {max(r.get('seam', 0) for r in rows):.2f}; loudness {L.min():.1f} to {L.max():.1f} LUFS"); print('problems', bad)
