#!/usr/bin/env python3
"""Reads mix.json of sound.mjs or sound-replay.mjs and says what was heard, how loud, and what went wrong.
   python3 tools/sound-report.py dir/mix.json [--events] [--moments] [--lines] [--music] [--at 120-140]
Loudness is ITU-R BS.1770 (LUFS): momentary 400 ms, short term 3 s, gated for the whole. Peaks are sample peaks in dBFS."""
import json, math, sys, collections
a = [x for x in sys.argv[1:] if not x.startswith('--')]; opt = [x for x in sys.argv[1:] if x.startswith('--')]; J = json.load(open(a[0])); R = [[x if x is not None else 0 for x in r] for r in J['rows']]; BUS = J['bus']; n = len(BUS); every = not [o for o in opt if o != '--at']
db = lambda e: -0.691 + 10 * math.log10(e) if e > 1e-9 else -90.0
pk = lambda p: 20 * math.log10(p) if p > 1e-5 else -99.0
def span(t0, t1): return [r for r in R if t0 <= r[0] <= t1 + 0.1]
def mom(rows, b): # loudest 400 ms
    e = [r[1 + b] for r in rows]; return max((db(sum(e[i:i + 4]) / 4) for i in range(max(1, len(e) - 3))), default=-90)
def gated(e, w=4):
    L = [sum(e[i:i + w]) / w for i in range(0, max(1, len(e) - w + 1))]; L = [x for x in L if db(x) > -70]
    if not L: return -90
    g = sum(L) / len(L); L = [x for x in L if x > g / 10]; return db(sum(L) / len(L))
def peak(rows, b): return pk(max((r[1 + n + b] for r in rows), default=0))
def pct(v, k): v = sorted(v); return v[min(len(v) - 1, int(len(v) * k))] if v else -90
if every:
    print(f"{R[-1][0]:.0f} s, {len(J['log'])} events, {sum(J['counts'].values())} sounds of {len(J['counts'])} kinds, stolen {J['stolen']}, unknown ids {J['missing']}, errors {J.get('errors')}")
    print('bus      whole LUFS   loudest 0.4 s   10%..95% of 3 s    peak dBFS   blocks over -1 dBFS')
    for b, k in enumerate(BUS):
        e = [r[1 + b] for r in R]; st = [db(sum(e[i:i + 30]) / 30) for i in range(0, len(e) - 29, 10)]; print(f"{k:8} {gated(e):8.1f} {mom(R, b):14.1f} {pct(st, .1):12.1f} ..{pct(st, .95):6.1f} {peak(R, b):12.1f} {sum(r[1 + n + b] > 0.891 for r in R):12}")
log = J['log']
if every or '--events' in opt:
    E = collections.OrderedDict()
    for e in log:
        q = E.setdefault(e['n'], {'n': 0, 'heard': 0, 'ids': collections.Counter(), 'no': collections.Counter()}); q['n'] += 1; ok = [s for s in e['s'] if not s.get('no')]; q['heard'] += bool(ok)
        for s in ok: q['ids'][s['id']] += 1
        for s in e['s']:
            if s.get('no'): q['no'][f"{s['id']}: {s['no']}"] += 1
    print('\nevent                      times  heard   sounds (refused)')
    for k, q in sorted(E.items(), key=lambda x: (x[1]['heard'] > 0, x[0])):
        if q['heard'] or '--silent' in opt or every: print(f"{k:26} {q['n']:5} {q['heard']:6}   {' '.join(f'{i}x{c}' for i, c in q['ids'].most_common(9))}{'  (' + ', '.join(f'{i} x{c}' for i, c in q['no'].most_common(4)) + ')' if q['no'] else ''}")
if every or '--lines' in opt:
    L = [l for l in J['lines'] if l.get('at') is not None]; D = [e for e in log if e['n'] in ('dialogue:line', 'dialogue:end')]; print(f"\n{len(J['lines'])} lines asked for, {len(L)} spoken"); rows = []
    for l in L:
        beg = next((e for e in reversed(D) if e['n'] == 'dialogue:line' and e['d'].get('key') == l['key'] and e['t'] <= l['t'] + 0.3), None); end = next((e for e in D if e['n'] == 'dialogue:end' and e['d'].get('key') == l['key'] and e['t'] >= l['at']), None); dur = l.get('buf') or 0; dur = dur if dur < 60 else 0; stop = l.get('end') or 0; rows.append((l['key'], l['at'], stop, dur, l['at'] - beg['t'] if beg else None, end['t'] - stop if end and stop else None, end['d'].get('cut') or end['d'].get('skipped') if end else None))
    for i, (k, at, stop, dur, late, tail, cut) in enumerate(rows):
        bad = []; nx = rows[i + 1][1] if i + 1 < len(rows) else 1e9
        if stop and stop > nx + 0.2: bad.append(f'OVERLAPS the next by {stop - nx:.2f} s')
        if stop and dur and stop - at < dur - 0.25: bad.append(f'CUT: {stop - at:.1f} of {dur:.1f} s')
        if late is None: bad.append('no subtitle')
        elif abs(late) > 0.15: bad.append(f'voice {late:+.2f} s after its subtitle')
        if tail is not None and abs(tail) > 0.5: bad.append(f'subtitle leaves {tail:+.2f} s after the voice')
        s = span(at, stop or at + dur); v, m, o = gated([r[3] for r in s]), gated([r[2] for r in s]), gated([r[4] + r[5] for r in s])
        if v - m < 8: bad.append(f'music only {v - m:.0f} LU under')
        if v - o < 4: bad.append(f'world only {v - o:.0f} LU under')
        print(f"{at:8.1f} {k:18} {dur:5.1f} s  voice {v:6.1f}  music {m:6.1f}  world {o:6.1f}  mix {gated([r[1] for r in s]):6.1f}  {'; '.join(bad)}")
if every or '--music' in opt:
    print('\nmusic')
    for m in J['music']: print('  ' + ' '.join(f'{k}={v}' for k, v in m.items() if v is not None))
if every or '--moments' in opt: # the loudest 400 ms in the second and a half after each kind of event, median of up to 60
    M = collections.defaultdict(list)
    for e in log:
        for s in e['s']:
            if not s.get('no') and not s.get('loop') and len(M[s['id']]) < 60: r = span(e['t'] + (s.get('dl') or 0), e['t'] + (s.get('dl') or 0) + 0.9); M[s['id']].append((max(mom(r, 3), mom(r, 5)), mom(r, 0), peak(r, 0), s['d'], s['g']))
    print('\nsound                       n   effects LUFS   mix LUFS   mix peak   distance   (medians, loudest 0.4 s within 0.9 s, whatever else was sounding included)')
    med = lambda v: sorted(v)[len(v) // 2]
    for k, v in sorted(M.items(), key=lambda x: -med([q[0] for q in x[1]])): print(f"{k:26} {J['counts'].get(k, 0):4} {med([q[0] for q in v]):10.1f} {med([q[1] for q in v]):11.1f} {med([q[2] for q in v]):10.1f} {med([q[3] for q in v]):10.1f}")
w = next((sys.argv[i + 1] for i, x in enumerate(sys.argv) if x == '--at' and i + 1 < len(sys.argv)), None)
if w:
    t0, t1 = map(float, w.split('-'))
    for e in log:
        if t0 <= e['t'] <= t1 and (e['s'] or not e['n'].startswith(('stats', 'input', 'player:state'))): print(f"{e['t']:8.2f} {e['n']:22} {str(e.get('d'))[:110]:110} {' '.join(s['id'] + ('!' + str(s['no']) if s.get('no') else '') for s in e['s'])}")
    for r in span(t0, t1)[::5]: print(f'{r[0]:8.1f} ' + ' '.join(f'{k} {db(r[1 + b]):6.1f}' for b, k in enumerate(BUS)))
