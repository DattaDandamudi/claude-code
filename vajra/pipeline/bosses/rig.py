"""The Quaternius UAL skeleton (CC0) with joints moved to a boss's proportions. Rest rotations are the library's own, so its clips play as they are; extra bones (doors, ribs, jaw, cloak) have world-aligned rest axes."""
import json, os, numpy as np
from cfg import *
def qm(q): x, y, z, w = np.asarray(q, 'f8') / np.linalg.norm(q); return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
def mq(m):
    K = np.array([[m[0, 0] - m[1, 1] - m[2, 2], 0, 0, 0], [m[0, 1] + m[1, 0], m[1, 1] - m[0, 0] - m[2, 2], 0, 0], [m[0, 2] + m[2, 0], m[1, 2] + m[2, 1], m[2, 2] - m[0, 0] - m[1, 1], 0], [m[2, 1] - m[1, 2], m[0, 2] - m[2, 0], m[1, 0] - m[0, 1], m[0, 0] + m[1, 1] + m[2, 2]]]) / 3; w, V = np.linalg.eigh(K); q = V[:, np.argmax(w)]; return q if q[3] >= 0 else -q
def M4(R, t): m = np.eye(4); m[:3, :3] = R; m[:3, 3] = t; return m
class Ual:
    def __init__(s):
        g = s.g = json.load(open(UAL)); s.buf = open(os.path.join(os.path.dirname(UAL), g['buffers'][0]['uri']), 'rb').read(); N = s.nodes = g['nodes']; root = next(i for i, n in enumerate(N) if n['name'] == 'root'); s.names = []; s.par = []; s.t = []; s.q = []
        def rec(i, p): k = len(s.names); s.names.append(N[i]['name']); s.par.append(p); s.t.append(np.array(N[i].get('translation') or [0, 0, 0], 'f8')); s.q.append(np.array(N[i].get('rotation') or [0, 0, 0, 1], 'f8')); [rec(c, k) for c in sorted(N[i].get('children', []), key=lambda c: N[c]['name'])]
        rec(root, -1); s.ix = {n: i for i, n in enumerate(s.names)}; s.R, s.P = [], []
        for i, p in enumerate(s.par): R = qm(s.q[i]); s.R.append(R if p < 0 else s.R[p] @ R); s.P.append(s.t[i].copy() if p < 0 else s.P[p] + s.R[p] @ s.t[i])
        s.anim = {a['name']: a for a in g['animations']}
    def acc(s, i): a = s.g['accessors'][i]; v = s.g['bufferViews'][a['bufferView']]; n = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}[a['type']]; return np.frombuffer(s.buf, 'f4', a['count'] * n, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, n)
    def sample(s, clip, t):
        a = s.anim[clip]; q = {}; tr = {}
        for c in a['channels']:
            sm = a['samplers'][c['sampler']]; T = s.acc(sm['input'])[:, 0]; X = s.acc(sm['output']); nm = s.nodes[c['target']['node']]['name']; pth = c['target']['path']
            if pth == 'scale': continue
            tt = min(t, T[-1]); j = int(np.clip(np.searchsorted(T, tt) - 1, 0, max(0, len(T) - 2))); k = min(j + 1, len(T) - 1); u = 0 if T[k] == T[j] else np.clip((tt - T[j]) / (T[k] - T[j]), 0, 1); A, B = X[j], X[k]
            if pth == 'rotation': B = -B if A @ B < 0 else B; q[nm] = qm(A * (1 - u) + B * u)
            else: tr[nm] = A * (1 - u) + B * u
        return q, tr
    def dur(s, clip): return max(float(s.acc(m['input'])[-1, 0]) for m in s.anim[clip]['samplers'])
_U = None
def ual():
    global _U; _U = _U or Ual(); return _U
class Rig:
    """names par restR restP hipScale. extra: [(name, parent, world position)]"""
    def __init__(s, boss, extra=()):
        u = s.u = ual(); s.names = list(u.names); s.par = list(u.par); s.ix = dict(u.ix); s.restR = [r.copy() for r in u.R]; s.restP = [None] * len(s.names); H = J[boss]; hs, sp, fs = HAND[boss]
        for i, nm in enumerate(s.names):
            if nm == 'root': s.restP[i] = np.zeros(3); continue
            b = nm[4:]; sd = 1; 
            if b[-2:] in ('.L', '.R'): sd = 1 if b[-1] == 'L' else -1; b = b[:-2]
            k = b.replace('.', '')
            if k in H: s.restP[i] = np.array(H[k], float) * [sd, 1, 1]
            else: hd = 'DEF-hand' + nm[-2:]; d = u.P[i] - u.P[u.ix[hd]]; k1 = nm[:-3] + '1' + nm[-2:]; d1 = u.P[u.ix[k1]] - u.P[u.ix[hd]]; s.restP[i] = np.array(H['hand'], float) * [sd, 1, 1] + (d1 * hs + (d - d1) * fs) * [1, 1, sp]
        for nm, p, pos in extra: s.ix[nm] = len(s.names); s.names.append(nm); s.par.append(s.ix[p]); s.restR.append(np.eye(3)); s.restP.append(np.array(pos, float))
        s.hipScale = s.restP[s.ix['DEF-hips']][1] / u.P[u.ix['DEF-hips']][1]
    def pos(s, n): return s.restP[s.ix[n]]
    def local(s, i): p = s.par[i]; R = s.restR[i] if p < 0 else s.restR[p].T @ s.restR[i]; t = s.restP[i] if p < 0 else s.restR[p].T @ (s.restP[i] - s.restP[p]); return t, mq(R)
    def bind(s): return np.array([M4(R, t) for R, t in zip(s.restR, s.restP)])
    def clipM(s, clip, t, over=None):
        """bind mesh -> pose, a 4x4 per joint, and the joints' world matrices. over: {bone: world-axis rotation applied in its parent frame}"""
        q, tr = s.u.sample(clip, t) if clip else ({}, {}); G = []; out = []
        for i, nm in enumerate(s.names):
            p = s.par[i]; lt, lq = s.local(i); L = qm(lq)
            if nm in q: L = q[nm]
            if nm in ('DEF-hips', 'root') and nm in tr: lt = np.asarray(tr[nm], 'f8') * s.hipScale
            if over and nm in over: L = L @ over[nm]
            m = (G[p] if p >= 0 else np.eye(4)) @ M4(L, lt); G.append(m); out.append(m @ np.linalg.inv(M4(s.restR[i], s.restP[i])))
        return np.array(out), np.array(G)
def skin(v, W, M):
    A = np.einsum('vj,jab->vab', W, M[:, :3, :]); return np.einsum('vab,vb->va', A[:, :, :3], v) + A[:, :, 3]
if __name__ == '__main__':
    u = ual(); print(len(u.names), 'hips', u.P[u.ix['DEF-hips']]); h = u.P[u.ix['DEF-hand.L']]
    for n, p in zip(u.names, u.P):
        if n.endswith('.L') and ('f_' in n or 'thumb' in n): print(n, (p - h).round(4), 'y', u.R[u.ix[n]][:, 1].round(2), 'x', u.R[u.ix[n]][:, 0].round(2))
    print([a for a in u.anim])
