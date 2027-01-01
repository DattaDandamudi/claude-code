"""python3 build.py [-o out_dir]   builds every clip, writes assets/models/anim_humanoid.glb and anim_events.json"""
import sys, os, json, importlib, time
from reg import *; import reg; from events import *; from meta import EV; from gltfio import Writer
OUT = sys.argv[sys.argv.index('-o') + 1] if '-o' in sys.argv else os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../assets/models')
DROP = ('Dance_', 'Driving_', 'Pistol_', 'Swim_')
# what the game may cancel from, for the library's own actions (seconds); loops need nothing
UALEV = dict(Sword_Attack=dict(hit=True, cancel=.72), Sword_Attack_RM=dict(hit=True, cancel=.72), Punch_Jab=dict(hit=[.12, .26], cancel=.42), Punch_Cross=dict(hit=[.2, .36], cancel=.55), Spell_Simple_Shoot=dict(hit=[.12, .2], cancel=.32), Roll=dict(cancel=.85), Roll_RM=dict(cancel=.85), Jump_Land=dict(cancel=.25), Hit_Chest=dict(cancel=.3), Hit_Head=dict(cancel=.3))
def rnd(x): return [round(float(a), 3) for a in x] if np.ndim(x) else round(float(x), 3)
def main():
    t0 = time.time(); w = Writer(); E = {}; gap = 0.
    for m in ('clips_hero', 'clips_move', 'clips_foes'):
        try: importlib.import_module(m)
        except ModuleNotFoundError as e:
            if e.name != m: raise
    for n in sorted(S.anims):
        if n.startswith(DROP): continue
        dur = S.dur(n); F = int(round(dur * 24)) + 1; q, hip, root = S.sample(n, np.arange(F) / 24); rm = n.endswith('_RM'); D, P = S.fk(q, hip, None); loop = n.endswith('_Loop') or n in ('Idle_Loop', 'Sword_Idle'); tr = root if rm else np.zeros((F, 3))
        if loop: # the source's own seams are up to a few degrees: spread over the last quarter
            u = smooth(np.clip((np.arange(F) / (F - 1) - .75) / .25, 0, 1)); hip = hip + u[:, None] * (hip[0] - hip[-1]); gap = max(gap, np.degrees(np.linalg.norm(qlog(qmul(qinv(q[-1]), q[0])), axis=-1)).max()); q = np.stack([qmul(q[:, j], qpow(np.repeat(qmul(qinv(q[-1:, j]), q[:1, j]), F, 0), u)) for j in range(q.shape[1])], 1); D, P = S.fk(q, hip, None)
        w.clip(n, q, hip, 24, root if rm else None); e = E[n] = dict(dur=rnd((F - 1) / 24), loop=loop)
        if n != 'A_TPose':
            st = footfalls(D, P, tr, loop, 24, dur) if any(k in n for k in ('Walk', 'Jog', 'Sprint', 'Crouch_Fwd', 'Push', 'Roll', 'Land', 'Sword_Attack')) else []
            if st: e['steps'] = [dict(t=a, foot=b) for a, b in st]
        if loop and any(k in n for k in ('Walk', 'Jog', 'Sprint', 'Crouch_Fwd', 'Push')): e['mps'] = rnd(ground_speed(D, P, tr, 24)); e['stride'] = rnd(e['mps'] * dur)
        for k, v in UALEV.get(n, {}).items(): e[k] = list(swing(D, P, tr, 24)[:2]) if v is True else v
    for n, f in reg.CLIPS.items():
        act, c, D, P, info, warn = finish(n); q = S.local(D); w.clip(n, q, P[:, J['DEF-hips']] - 0, 30); dur = (act.F - 1) / FPS; ev = {**act.ev, **EV.get(n, {})}; e = E[n] = dict(dur=rnd(dur), loop=bool(act.loop))
        if 'hit' in ev: e['hit'] = ev['hit']; 
        elif 'contact' in ev: a, b, pk = swing(D, P, act.tr, FPS, ev['contact'], ev.get('hand', 'R'), ev.get('weapon', True), ev.get('lo', .35)); e['hit'] = [min(a, ev['contact'] - .02), rnd(max(b, ev['contact'] + .04))]
        if 'contact' in ev: e['contact'] = ev['contact']
        if 'cancel' in ev: e['cancel'] = ev['cancel']
        st = ev.get('steps', footfalls(D, P, act.tr, act.loop, FPS, dur))
        if st: e['steps'] = [dict(t=a, foot=b) for a, b in st]
        so = [dict(t=whoosh(D, P, act.tr, FPS, ev.get('contact', ev.get('hit', [0])[0]), ev.get('hand', 'R')), id=i) if t == 'swing' else dict(t=t, id=i) for t, i in ev.get('sound', [])]
        if so: e['sound'] = sorted(so, key=lambda x: x['t'])
        if 'contact' in ev and ev.get('weapon', True): e['whoosh'] = whoosh(D, P, act.tr, FPS, ev['contact'], ev.get('hand', 'R'))
        if ev.get('gait'): e['mps'] = rnd(ground_speed(D, P, act.tr, FPS)); e['stride'] = rnd(e['mps'] * dur)
        elif np.ptp(act.tr, axis=0).max() > .04: d = act.tr[-1] - act.tr[0]; sp = np.linalg.norm(act.tr - act.tr[0], axis=-1); tt = np.nonzero(sp > sp.max() * .98)[0][0] / FPS; e['travel'] = [rnd(d[0]), rnd(d[2])]; e['travelT'] = rnd(tt)
        if 'x' in ev: e.update(ev['x'])
    os.makedirs(OUT, exist_ok=True); z = w.save(OUT + '/anim_humanoid.glb', dict(source='Universal Animation Library by Quaternius, CC0 1.0; new clips for VAJRA; parts based on mocap.cs.cmu.edu')); json.dump(E, open(OUT + '/anim_events.json', 'w'), separators=(',', ':'))
    print(f'{len(w.anims)} clips, {z/1e6:.2f} MB, {w.keys}/{w.full} keys, source seams closed up to {gap:.1f} deg, worst reduction error {w.err:.3f} deg, {time.time()-t0:.0f} s')
    return E
if __name__ == '__main__':
    E = main()
    if '-v' in sys.argv: [print(n, json.dumps(e)) for n, e in E.items()]
