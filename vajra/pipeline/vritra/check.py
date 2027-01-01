"""Numbers that must hold.    python check.py"""
import os, json, struct, numpy as np
from scipy.spatial import cKDTree
import body as bd, form as fm
from glb import ROOT, OUT
b = np.load(f'{OUT}/body.npz'); z = np.load(f'{OUT}/low.npz'); ok = True
def end(n, l, z0): V = b[f'{n}.{l}.V']; return V[np.abs(V[:, 2] - z0) < 1e-6]
def say(t, v, lim): global ok; good = v <= lim; ok &= good; print('ok  ' if good else 'FAIL', t, f'{v:.2e}')
for l in range(3):
    ref = end('ring_a', l, 0.)
    for n, e in [(n, e) for n in ('ring_a', 'ring_b', 'ring_wound_l', 'ring_wound_r') for e in (0., 4.)] + [('tail', 0.), ('neck', -8.)]: E = end(n, l, e); d = max(cKDTree(ref[:, :2]).query(E[:, :2])[0].max(), cKDTree(E[:, :2]).query(ref[:, :2])[0].max()); d > 1e-4 and say(f'LOD{l} end of {n} at {e}', d, 1e-4)
    print('ok   ring ends LOD', l, len(ref), 'vertices')
r = bd.loop(z); E = end('neck', 0, 0.); say('neck edge on the head', cKDTree(r).query(E)[0].max(), 1e-5); say('head edge on the neck', cKDTree(E).query(r)[0].max(), 1e-5)
import parts as pt; from clay import unit
g = pt.GAZE(1); m = (z['K'] == 1) & (z['V'][:, 0] > 0); c = z['V'][m] - fm.ry(fm.EYE, 1); ang = lambda P: np.degrees(np.arctan2(P[:, 1], P @ g)); mid = np.abs(c @ unit(np.cross((0, 1, 0), g))) < .12; a0, a1 = ang(c[mid]).min(), ang((c + z['m_lid_close'][m])[mid]).min(); say(f'lid edge {a0:.0f} -> {a1:.0f} degrees with lid_close', a1, -45)
W = z['W']; say('weights sum', float(np.abs(W.sum(1) - 1).max()), 1e-4); U = z['UV']; say('uv inside', float(max(-U.min(), U.max() - 1)), 1e-3)
for n in ('vritra_head', 'vritra_body'):
    f = open(f'{ROOT}/assets/models/{n}.glb', 'rb').read(); j = json.loads(f[20:20 + struct.unpack('<I', f[12:16])[0]]); im = {i['name']: j['bufferViews'][i['bufferView']]['byteLength'] // 1024 for i in j['images']}; say(f'{n} MB', len(f) / 2 ** 20, 16 if 'head' in n else 10); print('    ', im, j['extensionsUsed'], [m['name'] for m in j['materials']])
    for m in j['meshes']: p = m['primitives']; print('     ', m['name'], sum(j['accessors'][q['indices']]['count'] // 3 for q in p), 'tris', sum(j['accessors'][q['attributes']['POSITION']]['count'] for q in p), 'vertices', len(p[0].get('targets', [])), 'morphs')
print('ALL GOOD' if ok else 'PROBLEMS')
