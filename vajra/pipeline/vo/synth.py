"""Every spoken line of the game, in two languages, on this machine.
  python synth.py raw     <work>  [key-prefix ...]     Kokoro-82M: phonemes -> clean voice, cached in <work>/raw   (slow: about real time)
  python synth.py render  <work>  [key-prefix ...]     character chain, trim, -18 LUFS, 64 kbps mono MP3 -> assets/audio/vo/<en|hi>/<key>.mp3, and vo.json
  python synth.py verify  <work>  [key-prefix ...]     length, loudness, peaks, silence, size; then faster-whisper writes down what it hears in the raw and in the finished file (-noear: skip; -rawonly: the clean voice alone; VO_EAR=dl/<model>)
<work> holds lines.json (node pipeline/vo/build.mjs <work>/lines.json) and dl/ with kokoro-v1.0.onnx, voices-v1.0.bin and a faster-whisper model. Nothing in <work> ships."""
import sys, os, json, re, hashlib, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, scipy.signal as S
import g2p, fx
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..')); OUT = os.path.join(ROOT, 'assets/audio/vo')
MODE, WORK = sys.argv[1], sys.argv[2]; WANT = [a for a in sys.argv[3:] if not a.startswith('-')]; FORCE = '-f' in sys.argv; LANGS = [l for l in ('en', 'hi') if '-' + l in sys.argv] or ['en', 'hi']
THREADS = int(os.environ.get('VO_THREADS', '3'))
# voices: a blend of style vectors. Every blend keeps a Hindi-trained voice in the lead for the accent; the English-trained partner gives it a steadier studio tone. down: the size of the speaker (pitch and throat together).
CAST = {
    'arani':    dict(en='hf_beta:.35+hf_alpha:.3+bf_emma:.35', hi='hf_beta:.45+hf_alpha:.4+bf_emma:.15', down=.985, pace=.96, stop=.42, comma=1.2),
    'dadhichi': dict(en='hm_omega:.55+bm_george:.45', hi='hm_omega:.7+bm_george:.3', down=.95, pace=.9, stop=.55, comma=1.4),
    'tvashtr':  dict(en='hm_psi:.55+am_onyx:.45', hi='hm_psi:.75+am_onyx:.25', down=.8, pace=.88, stop=.8, comma=1.5),
    'vritra':   dict(en='hm_omega:.6+am_fenrir:.4', hi='hm_omega:.8+am_fenrir:.2', down=.69, pace=.74, stop=.95, comma=1.6),
    'shushna':  dict(en='hm_psi:.65+bm_lewis:.35', hi='hm_psi:.85+bm_lewis:.15', down=1.07, pace=.82, stop=.65, comma=1.5),
    'yantra':   dict(en='hm_psi:.5+am_michael:.5', hi='hm_psi:.75+am_michael:.25', down=.88, pace=.82, stop=.6, comma=1.3),
    'indra':    dict(en='hm_omega:.55+bm_daniel:.45', hi='hm_omega:.75+bm_daniel:.25', down=.85, pace=.9, stop=.8, comma=1.4),
}
try: TAKES = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'takes.json')))   # retakes: {"<lang>/<key>": {"voice"?, "pace"?, "ph"?, "say"?, "split"?, "floor"?}}; split speaks each sentence on its own; floor is how quiet a gap must be, in dB under the loudest sound
except FileNotFoundError: TAKES = {}
LINES = json.load(open(os.path.join(WORK, 'lines.json')))
def jobs():
    for l in LINES:
        if WANT and not any(l['key'].startswith(w) for w in WANT): continue
        for g in LANGS: yield l, g, {**{k: v for k, v in CAST[l['speaker']].items() if k not in ('en', 'hi')}, 'voice': CAST[l['speaker']][g], **TAKES.get(f"{g}/{l['key']}", {})}
def phon(l, g, c):
    f = g2p.en if g == 'en' else g2p.hi; t = c.get('say') or l[g]; return c['ph'] if 'ph' in c else ' | '.join(f(x) for x in re.findall(r'[^.?!।]+[.?!।]+', t)) if c.get('split') else f(t)
def rawpath(l, g, c):
    speed = c.get('speed') or c['pace'] * l['pace'] / c['down']; h = hashlib.sha1(json.dumps([phon(l, g, c), c['voice'], round(speed, 4)]).encode()).hexdigest()[:10]; return os.path.join(WORK, 'raw', f"{g}.{l['key']}.{h}.npy"), speed

def raw():
    import onnxruntime as ort; from kokoro_onnx import Kokoro
    os.makedirs(os.path.join(WORK, 'raw'), exist_ok=True); todo = [(l, g, c) for l, g, c in jobs() if not os.path.exists(rawpath(l, g, c)[0])]; print('to speak:', len(todo), flush=True)
    if not todo: return
    o = ort.SessionOptions(); o.intra_op_num_threads = THREADS; k = Kokoro.from_session(ort.InferenceSession(os.path.join(WORK, 'dl/kokoro-v1.0.onnx'), o, providers=['CPUExecutionProvider']), os.path.join(WORK, 'dl/voices-v1.0.bin')); t0 = time.time(); styles = {}
    for n, (l, g, c) in enumerate(todo):
        v = c['voice']
        if v not in styles: styles[v] = sum(float(b or 1) * k.get_voice_style(a) for a, _, b in (x.partition(':') for x in v.split('+'))).astype(np.float32)
        p, speed = rawpath(l, g, c); ph = phon(l, g, c); odd = [x for x in ph if x not in k.tokenizer.vocab and x != '|']
        if odd: print('NOT IN VOCAB', l['key'], g, odd)
        takes = [k.create(q.strip(), voice=styles[v], speed=float(np.clip(speed, .5, 2)), is_phonemes=True, trim=False) for q in ph.split('|')]; sr = 24000
        def core(a): e = np.convolve(np.abs(a), np.ones(240) / 240, 'same'); on = np.where(e > e.max() * .02)[0]; return a[max(0, on[0] - 600):on[-1] + 1200]
        a = takes[0][0] if len(takes) == 1 else np.concatenate([np.concatenate([core(q[0]), np.zeros(int(c['stop'] * .8 * sr), np.float32)]) for q in takes]); np.save(p, a.astype(np.float32)); print(f"{n + 1}/{len(todo)} {time.time() - t0:5.0f}s {g} {l['key']} {len(a) / sr:.1f}s", flush=True)

def voice_of(l, g, c):
    a = np.load(rawpath(l, g, c)[0]).astype(np.float64); a = S.resample_poly(a, 4, 3); d = round(c['down'] * 200)   # 24 -> 32 kHz, then a bigger or smaller speaker
    if d != 200: a = S.resample_poly(a, 200, d)
    a = fx.trim(a / (np.abs(a).max() + 1e-9) * .5); t = l[g]; n = len(t); marks = [((m.end()) / n, m.group(0)[0] in '.?!।:') for m in re.finditer(r'[.?!।:,]+(?=\s)', t)]   # letters are a fair clock
    return fx.breathe(a, marks, c['stop'], c['comma'], c.get('floor', -36))
def render():
    for g in LANGS: os.makedirs(os.path.join(OUT, g), exist_ok=True)
    try: vo = json.load(open(os.path.join(OUT, 'vo.json')))
    except Exception: vo = {}
    for l, g, c in jobs():
        if not os.path.exists(rawpath(l, g, c)[0]): print('no raw for', g, l['key']); continue
        f = c.get('fx') or l['fx'] or ('release' if l['key'] in ('vritra.thanks', 'vritra.last') else None); x = fx.CHAIN[l['speaker']](voice_of(l, g, c), f); x = fx.trim(x, -52, .02, .05); x = np.concatenate([np.zeros(int(.02 * fx.SR)), x, np.zeros(max(int(.03 * fx.SR), int(1.52 * fx.SR) - len(x)))]); x = fx.master(x)   # never under a second and a half, so that nobody has to hurry to read it
        p = os.path.join(OUT, g, l['key'] + '.mp3'); fx.mp3(x, p); ceil = -1.5
        for _ in range(3):   # the encoder's low-pass takes a little loudness with it, and its rounding can lift a peak: listen to the file, and correct
            y = fx.read(p); off = -18 - fx.lufs(y); over = fx.true_peak(y) > -1
            if abs(off) < .1 and not over: break
            ceil -= over * .9; x = fx.master(x, fx.lufs(x) + off, ceil); fx.mp3(x, p)
        e = vo.setdefault(l['key'], {}); e[g] = round(len(x) / fx.SR, 2); e['speaker'] = l['speaker']
    order = {l['key']: {k: vo[l['key']][k] for k in ('en', 'hi', 'speaker') if k in vo[l['key']]} for l in LINES if l['key'] in vo}
    with open(os.path.join(OUT, 'vo.json'), 'w') as fh: fh.write('{\n' + ',\n'.join(f'{json.dumps(k)}:{json.dumps(v, separators=(",", ":"))}' for k, v in order.items()) + '\n}\n')
    size = sum(os.path.getsize(os.path.join(OUT, g, f)) for g in ('en', 'hi') if os.path.isdir(os.path.join(OUT, g)) for f in os.listdir(os.path.join(OUT, g))); print('lines', len(order), 'size %.2f MB' % (size / 1e6))

norm = lambda s: re.sub(r'\s+', ' ', re.sub(r'[^\w\s\u0900-\u097F]', ' ', s.lower().replace('\u200d', ''))).strip()
def cer(a, b):
    a, b = norm(a), norm(b); d = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        p, d[0] = d[0], i
        for j, y in enumerate(b, 1): p, d[j] = d[j], min(d[j] + 1, d[j - 1] + 1, p + (x != y))
    return d[-1] / max(1, len(a))
def verify():
    bad = 0; rows = []; total = 0; ear = None
    if '-noear' not in sys.argv:
        from faster_whisper import WhisperModel; ear = WhisperModel(os.path.join(WORK, os.environ.get('VO_EAR', 'dl/whisper-small')), device='cpu', compute_type='int8', cpu_threads=THREADS)
    def listen(x, sr, g): y = S.resample_poly(x, 16000, sr).astype(np.float32); s, _ = ear.transcribe(y, language=g, beam_size=3, condition_on_previous_text=False, without_timestamps=True); return ' '.join(z.text for z in s).strip()
    for l, g, c in jobs():
        p = os.path.join(OUT, g, l['key'] + '.mp3')
        if not os.path.exists(p): print('MISSING', g, l['key']); bad += 1; continue
        x = fx.read(p); d = len(x) / fx.SR; L = fx.lufs(x); T = fx.true_peak(x); e = fx.env(x, 10); lead = np.argmax(e > e.max() * .03) / fx.SR; end = (len(x) - 1 - np.argmax(e[::-1] > e.max() * .01)) / fx.SR; clip = int((np.abs(x) > .995).sum()); total += os.path.getsize(p); why = []
        q = e < e.max() * .004; r = m = 0
        for v in q: r = r + 1 if v else 0; m = max(m, r)
        if not 1.5 <= d <= 9: why.append('length')
        if abs(L + 18) > .6: why.append('loudness')
        if T > -.3 or clip: why.append('peak')
        if lead > .25 or d - end > .7: why.append('silence at an end')
        if m / fx.SR > 1.3: why.append('hole')
        h = hr = ''; cr = cf = 0
        if ear: a = np.load(rawpath(l, g, c)[0]).astype(np.float64); hr = listen(a, 24000, g); cr = cer(l[g], hr); h = hr if '-rawonly' in sys.argv else listen(x, fx.SR, g); cf = cer(l[g], h)
        bad += bool(why); rows.append(dict(key=l['key'], lang=g, dur=round(d, 2), lufs=round(L, 2), tp=round(T, 2), raw=round(cr, 3), fin=round(cf, 3), heard_raw=hr, heard=h, want=l[g], why=why))
        print(f"{g} {l['key']:20s} {d:5.2f}s {L:6.1f} LUFS {T:5.1f} dBTP  {'raw %.2f fin %.2f' % (cr, cf) if ear else ''} {' '.join(why)}", flush=True)
        if ear and max(cr, cf) > .12: print('      want', l[g]); print('      raw ', hr); print('      fin ', h, flush=True)
    json.dump(rows, open(os.path.join(WORK, f"verify{'-' + LANGS[0] if len(LANGS) == 1 else ''}.json"), 'w'), ensure_ascii=False, indent=1)
    for g in LANGS:
        R = [r for r in rows if r['lang'] == g]
        if R: print(g, len(R), 'files', '%.0f s' % sum(r['dur'] for r in R), 'mean error raw %.3f finished %.3f' % (np.mean([r['raw'] for r in R]), np.mean([r['fin'] for r in R])))
    print('%.2f MB' % (total / 1e6), 'problems', bad)
{'raw': raw, 'render': render, 'verify': verify}[MODE]()
