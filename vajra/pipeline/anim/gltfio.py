"""Writes the library as one GLB: the UAL skeleton under its own names, a skin so that loaders make bones of it, and every clip with reduced keys.
Rotations are normalised shorts (0.004 degree), hips translation is float. Keys stay on the frame grid of the clip, so a player that bakes at that rate gets the frames back."""
import json, struct
from ual import *
def ang(a, b): return np.degrees(2 * np.arccos(np.clip(np.abs(np.sum(a * b, -1)), 0, 1)))
def lerpq(T, q, K): k = np.clip(np.searchsorted(K, T, 'right') - 1, 0, len(K) - 2); a, b = K[k], K[k + 1]; return slerp(q[a], q[b], (T - a) / np.maximum(b - a, 1))
def lerpv(T, v, K): k = np.clip(np.searchsorted(K, T, 'right') - 1, 0, len(K) - 2); a, b = K[k], K[k + 1]; u = ((T - a) / np.maximum(b - a, 1))[:, None]; return v[a] * (1 - u) + v[b] * u
def reduce(v, tol, quat=True): # frames to keep so that interpolation stays inside tol (degrees or metres)
    F = len(v); T = np.arange(F)
    if F < 2: return np.array([0])
    K = np.array([0, F - 1])
    while True:
        e = ang(lerpq(T, v, K), v) if quat else np.linalg.norm(lerpv(T, v, K) - v, axis=-1); e[K] = 0; add = []
        for a, b in zip(K[:-1], K[1:]):
            if b - a > 1:
                i = a + 1 + int(np.argmax(e[a + 1:b]))
                if e[i] > tol: add.append(i)
        if not add: return K
        K = np.sort(np.concatenate([K, add]))
TOL = {}
for n in S.names: TOL[n] = .18 if any(k in n for k in ('thumb', 'f_')) else .04 if any(k in n for k in ('hips', 'spine', 'thigh', 'shin')) else .07 if 'forearm' in n or 'upper_arm' in n or 'shoulder' in n or n.endswith('root') else .1
class Writer:
    def __init__(s): s.bin = bytearray(); s.views = []; s.acc = []; s.anims = []; s.keys = s.full = 0; s.err = 0
    def view(s, raw): 
        while len(s.bin) % 4: s.bin.append(0)
        s.views.append(dict(buffer=0, byteOffset=len(s.bin), byteLength=len(raw))); s.bin += raw; return len(s.views) - 1
    def accessor(s, arr, type_, comp, view, off=0, norm=False, mm=False):
        a = dict(bufferView=view, componentType=comp, count=len(arr), type=type_)
        if off: a['byteOffset'] = off
        if norm: a['normalized'] = True
        if mm: a['min'] = [float(np.min(arr))]; a['max'] = [float(np.max(arr))]
        s.acc.append(a); return len(s.acc) - 1
    def clip(s, name, q, hip, fps, root=None):
        """q local rotations (F, n, 4), hip character-space position, root position for root-motion clips"""
        F = len(q); tm = bytearray(); td = {}; rows = []; ht = rot(qinv(S.q[0]), hip)
        def times(K):
            k = tuple(K)
            if k not in td: a = (np.array(K) / fps).astype('<f4'); td[k] = (len(tm), a); tm.extend(a.tobytes())
            return k
        data = bytearray()
        for j, n in enumerate(S.names):
            v = qalign(q[:, j].copy()); still = ang(v, v[:1]).max() < .01; K = np.array([0, F - 1]) if still else reduce(v, TOL[n]); s.full += F; s.keys += len(K)
            if not still: s.err = max(s.err, ang(lerpq(np.arange(F), v, K), v).max())
            if still: v = np.repeat(v[:1], F, 0)
            o = len(data); data += np.round(np.clip(nrm(v[K]), -1, 1) * 32767).astype('<i2').tobytes(); rows.append((j, 'rotation', times(K), o, len(K)))
        for j, v, on in ((S.ix['DEF-hips'], ht, True), (0, root, root is not None)):
            if on: K = reduce(v, .0008, False) if np.ptp(v, axis=0).max() > 1e-5 else np.array([0, F - 1]); o = len(data); data += v[K].astype('<f4').tobytes(); rows.append((j, 'translation', times(K), o, len(K)))
        tv = s.view(bytes(tm)); dv = s.view(bytes(data)); ta = {k: s.accessor(a, 'SCALAR', 5126, tv, o, mm=True) for k, (o, a) in td.items()}; sm, ch = [], []
        for j, path, k, o, c in rows: sm.append(dict(input=ta[k], output=s.accessor(np.empty(c), 'VEC4' if path == 'rotation' else 'VEC3', 5122 if path == 'rotation' else 5126, dv, o, norm=path == 'rotation'))); ch.append(dict(sampler=len(sm) - 1, target=dict(node=j, path=path)))
        s.anims.append(dict(name=name, samplers=sm, channels=ch))
    def save(s, path, extras=None):
        nodes = []
        for i, n in enumerate(S.names):
            d = dict(name=n, translation=[round(float(x), 7) for x in S.t[i]], rotation=[round(float(x), 7) for x in S.q[i]]); c = [k for k, p in enumerate(S.par) if p == i]
            if c: d['children'] = c
            nodes.append(d)
        nodes.append(dict(name='Armature', children=[0])); ib = np.zeros((S.n, 4, 4)); R = q2m(S.Q)
        for i in range(S.n): ib[i, :3, :3] = R[i].T; ib[i, :3, 3] = -R[i].T @ S.P[i]; ib[i, 3, 3] = 1
        v = s.view(np.transpose(ib, (0, 2, 1)).astype('<f4').tobytes()); a = s.accessor(ib, 'MAT4', 5126, v)
        g = dict(asset=dict(version='2.0', generator='vajra pipeline/anim', extras=extras or {}), scene=0, scenes=[dict(nodes=[S.n])], nodes=nodes, skins=[dict(name='UAL', joints=list(range(S.n)), skeleton=0, inverseBindMatrices=a)], animations=s.anims, accessors=s.acc, bufferViews=s.views, buffers=[dict(byteLength=len(s.bin))])
        j = json.dumps(g, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); s.bin += b'\0' * (-len(s.bin) % 4); g['buffers'][0]['byteLength'] = len(s.bin)
        with open(path, 'wb') as f: f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(s.bin))); f.write(struct.pack('<II', len(j), 0x4E4F534A) + j); f.write(struct.pack('<II', len(s.bin), 0x004E4942) + bytes(s.bin))
        return 28 + len(j) + len(s.bin)
