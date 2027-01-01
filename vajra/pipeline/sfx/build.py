"""python build.py [id ... | bank:NAME ... | all] [--pack]: renders recipes to WAV takes, then packs the takes into MP3 banks and writes assets/audio/manifest.json.
A bank starts with a marker click: the player measures where it lands after decoding and shifts all cue points, so encoder delay can never cut an attack or open a loop."""
import sys, os, json, glob, subprocess, time, traceback, soundfile as sf, numpy as np
from multiprocessing import get_context
import kit; from kit import *
for m in ('r_core', 'r_foes', 'r_astra', 'r_world', 'r_boss', 'r_amb'):
    if os.path.exists(f'{HERE}/{m}.py'): __import__(m)
OUT = os.path.abspath(HERE + '/../../assets/audio'); TK = SCR + '/takes'; MARK = .1; PAD = .07; os.makedirs(TK, exist_ok=True); os.makedirs(OUT + '/sfx', exist_ok=True)
def render(id):
    s = SOUNDS[id]; r = []
    for i in range(s['n']):
        seed(f'{id}/{i}')
        x = np.asarray(s['fn'](i), float); x = tidy(x, s['lo'])
        if s['loop']: L = s['loop']; x = loop(x, L, min(x.shape[-1] / SR - L - .002, 3.)); x = np.stack([x, x]) if s['ch'] == 2 and x.ndim == 1 else x; x = level(x, s['lufs'], s['pk'])
        else: x = trim(x, -40 if s['hit'] else -46, .0008, -56); x = x[..., :N(s['dur'])] if s['dur'] else x; x = fade(x, .0006 if s['hit'] else .003, min(.12, x.shape[-1] / SR * .25)); x = level(x, s['lufs'], s['pk'])
        assert np.isfinite(x).all(), id; f = f'{TK}/{id}.{i}.wav'; sf.write(f, x.T.astype('f4'), SR, subtype='FLOAT'); r.append(qa(x, s))
    for f in glob.glob(f'{TK}/{id}.*.wav'):
        if int(f.rsplit('.', 2)[1]) >= s['n']: os.remove(f)
    return r
def onset(x): # seconds until the first 50 ms peak is within 6 dB
    m = np.abs(x if x.ndim == 1 else x.mean(0)); k = m[:N(.12)].max(); return float(np.argmax(m > k * .5)) / SR
def qa(x, s): return dict(d=round(x.shape[-1] / SR, 3), pk=round(float(20 * np.log10(np.abs(x).max() + 1e-9)), 1), lufs=round(float(loud(x)), 1), dc=round(float(np.abs(x.mean(-1)).max()), 5), on=round(onset(x) * 1000, 1))
def job(id):
    t = time.time()
    try: return id, render(id), time.time() - t
    except Exception: return id, traceback.format_exc(limit=-3), 0
def marker(): n = N(.004); return np.hanning(n) * np.sin(2 * np.pi * 1500 * (T(n) - .002)) * 0 + np.r_[np.zeros(n // 2 - 20), np.hanning(41), np.zeros(n - n // 2 - 21)] * .95
# The mix, in dB, after every take has been levelled by loudness. What the player must react to stays on top; what merely tells of a body in a place sits well below it.
MIX = {'step_': -9, 'anklet': -10, 'foley_': -6, 'jump': -5, 'land_soft': -4, 'dodge': -3, 'roll': -5, 'cloth_flap': -5, 'breath_effort': -6, 'breath_hurt': -2, 'guard_up': -7, 'leather': -6, 'swing_light': -3, 'hit_bone': -3, 'hit_clay': -1.5, 'heal': -2,
       'husk_step': -8, 'husk_rasp': -4, 'husk_rattle': -5, 'husk_attack': -2, 'husk_wake': -1, 'brute_step': -5, 'brute_breath': -4, 'spitter_splat': -2, 'clatter': -3, 'debris_small': -4, 'hoof_scrape': -3, 'boss_shushna_step': -3, 'boss_yantra_step': -3,
       'boss_vritra_roar': 4, 'boss_vritra_sandhya': 2, 'boss_vritra_yawn': 2, 'boss_shushna_roar': 2, 'brute_roar': 1.5, 'thunder_near': 5, 'thunder_mid': 4, 'thunder_far': 3, 'gate_stone': 4, 'ui_confirm': -5, 'ui_back': -5, 'ui_close': -4, 'ui_page': -6, 'ui_deny': -4, 'ui_open': -2}
def mix_db(id): return MIX.get(id) if id in MIX else next((v for k, v in MIX.items() if k[-1] == '_' and id.startswith(k)), 0)
def pack(bank):
    S = [s for s in SOUNDS.values() if s['bank'] == bank and os.path.exists(f'{TK}/{s["id"]}.0.wav')]; ch = max(s['ch'] for s in S); q = kit.SETS.get(bank, {}).get('q', 64 if ch == 1 else 112)
    mk = marker(); head = np.zeros((ch, N(MARK * 2 + .05))); c = N(MARK); head[:, c - len(mk) // 2:c - len(mk) // 2 + len(mk)] = mk; parts = [head]; pos = head.shape[1]; man = {}
    for s in S:
        X = [np.atleast_2d(sf.read(f'{TK}/{s["id"]}.{i}.wav', always_2d=True, dtype='f8')[0].T) for i in range(s['n'])]; g = .8 / max(np.abs(x).max() for x in X); cues = []
        for x in X:
            n = x.shape[1]; x = np.repeat(x, ch, 0) if x.shape[0] < ch else x; x = x * g
            if s['loop']: w = N(PAD); x = np.c_[x[:, -w:], x, x[:, :w]]; cues.append([round((pos + w) / SR, 5), round(n / SR, 5)])
            else: cues.append([round(pos / SR, 5), round(n / SR, 4)])
            parts.append(x); pos += x.shape[1]; z = np.zeros((ch, N(.03))); parts.append(z); pos += z.shape[1]
        man[s['id']] = dict(b=bank, g=round(float(-20 * np.log10(g)) + mix_db(s['id']), 2), s=cues, **({'loop': 1} if s['loop'] else {}), **s['meta'])
    y = np.concatenate(parts, 1); w = f'{SCR}/{bank}.wav'; f = f'{OUT}/sfx/{bank}.mp3'; sf.write(w, y.T.astype('f4'), SR, subtype='FLOAT'); subprocess.check_call(['ffmpeg', '-v', 'error', '-y', '-i', w, '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', f'{q}k', '-compression_level', '2', '-ar', str(SR), f'{SCR}/{bank}.out.mp3']); subprocess.check_call(['cp', f'{SCR}/{bank}.out.mp3', f + '.part']); os.replace(f + '.part', f); os.remove(w)
    return dict(f=f'sfx/{bank}.mp3', ch=ch, dur=round(y.shape[1] / SR, 2), kb=os.path.getsize(f) // 1024, **{k: v for k, v in kit.SETS.get(bank, {}).items() if k != 'q'}), man
if __name__ == '__main__':
    a = [x for x in sys.argv[1:] if x[0] != '-']; ids = list(SOUNDS) if a == ['all'] else [i for i in SOUNDS if i in a or 'bank:' + SOUNDS[i]['bank'] in a]; bad = 0; log = json.load(open(SCR + '/qa.json')) if os.path.exists(SCR + '/qa.json') else {}
    if ids:
        with get_context('fork').Pool(3) as P:
            for id, r, t in P.imap_unordered(job, ids):
                if isinstance(r, str): bad += 1; print('FAIL', id, r); continue
                log[id] = r; w = [k for k in r if k['dc'] > .002 or (SOUNDS[id]['hit'] and k['on'] > 9) or k['lufs'] < SOUNDS[id]['lufs'] - 5]; print(f"{id:18s} {t:5.1f}s", *(f"{k['d']}/{k['pk']}/{k['lufs']}" + (f"/{k['on']}ms" if SOUNDS[id]['hit'] else '') for k in r[:4]), '  CHECK' if w else '', flush=True)
        json.dump(log, open(SCR + '/qa.json', 'w'))
    if '--pack' in sys.argv:
        B, M = {}, {}
        names = [b for b in dict.fromkeys(s['bank'] for s in SOUNDS.values()) if any(os.path.exists(f'{TK}/{s["id"]}.0.wav') for s in SOUNDS.values() if s['bank'] == b)]
        with get_context('fork').Pool(3) as P:
            for b, (q, m) in zip(names, P.imap(pack, names)): B[b] = q; M.update(m); print(b, q, flush=True)
        for k, (of, m) in kit.ALIAS.items(): M[k] = {**M[of], **m}
        for f in glob.glob(OUT + '/sfx/*.mp3'):
            if os.path.basename(f)[:-4] not in B: os.remove(f)
        json.dump(dict(v=1, sr=SR, mark=MARK, banks=B, sounds=M), open(OUT + '/manifest.json.part', 'w'), separators=(',', ':')); os.replace(OUT + '/manifest.json.part', OUT + '/manifest.json'); print('sounds', len(M), 'takes', sum(len(m['s']) for m in M.values()), 'MB', round(sum(b['kb'] for b in B.values()) / 1024, 2), 'manifest KB', os.path.getsize(OUT + '/manifest.json') // 1024)
    sys.exit(bad)
