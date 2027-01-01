"""Step 2. base.npz + cfg.DETAIL targets + hand sculpting -> body.npz in metres, Z up, facing -Y, exactly cfg.HEIGHT tall: verts, quads, uvs, joints of both rigs, expression deltas, fitted eyes/lashes/brows/teeth/tongue."""
import gzip, json, numpy as np; from cfg import *
TD = '/root/.config/blender/4.5/extensions/user_default/mpfb/data/targets/'
_c = {}
def target(n, nv):
    if n not in _c:
        d = np.zeros((nv, 3))
        for l in gzip.open(TD + n + '.target.gz', 'rt'):
            q = l.split()
            if len(q) == 4 and q[0][0] != '#': d[int(q[0])] = [float(x) for x in q[1:]]
        _c[n] = d
    return _c[n]
def obj(p):
    v, t, f, ft = [], [], [], []
    for l in open(p):
        q = l.split()
        if not q: continue
        if q[0] == 'v': v.append([float(x) for x in q[1:4]])
        elif q[0] == 'vt': t.append([float(x) for x in q[1:3]])
        elif q[0] == 'f': k = [x.split('/') for x in q[1:]]; k = k + [k[-1]] * (4 - len(k)); f.append([int(x[0]) - 1 for x in k]); ft.append([int(x[1]) - 1 for x in k])
    return np.array(v), np.array(t), np.array(f), np.array(ft)
def fit(mhclo, V):
    sc = np.ones(3); R = []; on = False
    for l in open(mhclo):
        q = l.split()
        if not q or q[0][0] == '#': continue
        if q[0] in ('x_scale', 'y_scale', 'z_scale'): a = 'xyz'.index(q[0][0]); sc[a] = abs(V[int(q[1])][a] - V[int(q[2])][a]) / float(q[3])
        elif q[0] == 'verts': on = True
        elif on and (q[0].lstrip('-').isdigit()):
            if len(q) == 1: i = int(q[0]); R.append([i, i, i, 1, 0, 0, 0, 0, 0])
            elif len(q) >= 9: R.append([float(x) for x in q[:9]])
        elif on: on = False
    R = np.array(R); I = R[:, :3].astype(int); return (V[I] * R[:, 3:6, None]).sum(1) + R[:, 6:9] * sc, I, R[:, 3:6]
def bump(V, c, r, d, sym=True): # soft radial push in MakeHuman dm space; falls off as (1-q^2)^2; sym mirrors in x
    o = V.copy(); c = np.array(c, 'f8'); d = np.array(d, 'f8'); r = np.broadcast_to(np.array(r, 'f8'), 3)
    for s in ((1, -1) if sym and abs(c[0]) > 1e-6 else (1,)): q = np.linalg.norm((V - c * [s, 1, 1]) / r, axis=1); w = np.clip(1 - q * q, 0, 1) ** 2; o += w[:, None] * d * [s, 1, 1]
    return o
def build(detail=DETAIL, sculpt=None):
    b = np.load(S + '/base.npz'); G = json.load(open(S + '/groups.json')); mh = b['mh'].astype('f8'); nv = len(mh)
    for k, w in detail.items():
        for s in ('l-', 'r-') if '/x-' in k else ('',): mh = mh + w * target(k.replace('/x-', '/' + s), nv)
    if sculpt: mh = sculpt(mh, G)
    LID = .12; u = 'expression/units/caucasian/'; mh = mh + LID * sum(target(u + n, nv) for n in ('eye-left-closure', 'eye-right-closure')) # lids at rest, not a stare
    body = np.array(G['body']); lo = mh[body][:, 1].min(); k = HEIGHT / np.ptp(mh[body][:, 1]); Z = lambda a: np.stack([a[:, 0], -a[:, 2], a[:, 1] - lo], 1) * k; dZ = lambda a: np.stack([a[:, 0], -a[:, 2], a[:, 1]], 1) * k
    out = {'v': Z(mh), 'f': b['f'], 'uv': b['uv'], 'unit': k}; u = 'expression/units/caucasian/'; T = lambda d: sum(w * target(u + n, nv) for n, w in d.items())
    ex = {'blink': T({'eye-left-closure': 1 - LID, 'eye-right-closure': 1 - LID}), 'brow_down': T({'eyebrows-left-down': 1, 'eyebrows-right-down': 1, 'nose-compression': .3}), 'jaw_open': T({'mouth-open': 1}), 'mouth_smile': T({'mouth-corner-puller': .8, 'eye-left-slit': .2, 'eye-right-slit': .2}), 'mouth_frown': T({'mouth-depression': .9, 'mouth-compression': .25})}
    for n, d in ex.items(): out['ex_' + n] = dZ(d)
    for n, p in (('eyes', 'eyes/high-poly/high-poly'), ('lashes', 'eyelashes/eyelashes02/eyelashes02'), ('brows', 'eyebrows/eyebrow001/eyebrow001'), ('teeth', 'teeth/teeth_base/teeth_base'), ('tongue', 'tongue/tongue01/tongue01')):
        v, I, w = fit(f'{MH}/{p}.mhclo', mh); _, t, f, ft = obj(f'{MH}/{p}.obj'); out[f'p_{n}_v'] = Z(v); out[f'p_{n}_f'] = f; out[f'p_{n}_uv'] = t[ft].astype('f4'); out[f'p_{n}_i'] = I; out[f'p_{n}_w'] = w
    for r in ('game_engine', 'default'):
        J = json.load(open(f'{S}/rig_{r}.json')); names = [str(x) for x in b[r + '_names']]
        def pt(e): s = e['strategy']; i = G[e['cube_name']] if s == 'CUBE' else [e['vertex_index']] if s == 'VERTEX' else e['vertex_indices']; return mh[i].mean(0)
        out[r + '_names'] = np.array(names); out[r + '_w'] = b[r + '_w']; out[r + '_head'] = Z(np.array([pt(J[n]['head']) for n in names])); out[r + '_tail'] = Z(np.array([pt(J[n]['tail']) for n in names]))
    return out
def sculpt(mh, G): return mh
if __name__ == '__main__': o = build(sculpt=sculpt); np.savez(S + '/body.npz', **o); print('body', 'unit', o['unit'], 'head height', np.ptp(o['v'][json.load(open(S + '/groups.json'))['body']][:, 2]))
