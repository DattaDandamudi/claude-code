"""The shared humanoid skeleton (Quaternius UAL, CC0) fitted to a body. Y up, facing +Z, metres. Rest rotations are the library's own; only joint positions move.
MakeHuman models in a relaxed A pose: that pose is written as a pose of the skeleton (D, one turn per joint) and the T-pose bind mesh comes from inverting the linear blend, so lowered arms look exactly as modelled."""
import json, os, numpy as np
from cfg import *
def qm(q): x, y, z, w = np.asarray(q, 'f8') / np.linalg.norm(q); return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
def mq(m):
    K = np.array([[m[0, 0] - m[1, 1] - m[2, 2], 0, 0, 0], [m[0, 1] + m[1, 0], m[1, 1] - m[0, 0] - m[2, 2], 0, 0], [m[0, 2] + m[2, 0], m[1, 2] + m[2, 1], m[2, 2] - m[0, 0] - m[1, 1], 0], [m[2, 1] - m[1, 2], m[0, 2] - m[2, 0], m[1, 0] - m[0, 1], m[0, 0] + m[1, 1] + m[2, 2]]]) / 3; w, V = np.linalg.eigh(K); q = V[:, np.argmax(w)]; return q if q[3] >= 0 else -q
def minrot(a, b):
    a = a / np.linalg.norm(a); b = b / np.linalg.norm(b); c = float(a @ b); v = np.cross(a, b); K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]]); return np.eye(3) + K + K @ K / (1 + c)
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
    """names par restR restP (bind), D (turn rest -> modelled pose), poseP (joints in the modelled pose), hipScale"""
    def __init__(s, H, tails):
        """H: joint name -> position in the modelled pose; tails: fingertip joints -> tip position"""
        u = s.u = ual(); s.names = list(u.names); s.par = list(u.par); s.ix = dict(u.ix); s.restR = [r.copy() for r in u.R]; n = len(s.names); H = {**H, 'root': np.zeros(3)}; up = {k: u.P[u.ix[k]] for k in u.names}
        s.hipScale = H['DEF-hips'][1] / up['DEF-hips'][1]; s.poseP = [H[x] for x in s.names]; D = [np.eye(3)] * n; kids = {'DEF-upper_arm': 'DEF-forearm', 'DEF-forearm': 'DEF-hand', 'DEF-thigh': 'DEF-shin', 'DEF-shin': 'DEF-foot'}
        for i, nm in enumerate(s.names):
            p = s.par[i]; Dp = D[p] if p >= 0 else np.eye(3); base = nm[:-2] if nm[-2:] in ('.L', '.R') else nm; sd = nm[-2:]
            if base in kids: c = kids[base] + sd; D[i] = minrot(Dp @ (up[c] - up[nm]), H[c] - H[nm]) @ Dp
            elif base == 'DEF-hand':
                def fr(Q): a = Q['DEF-f_middle.01' + sd] * .5 + Q['DEF-f_ring.01' + sd] * .5 - Q[nm]; a /= np.linalg.norm(a); b = Q['DEF-f_index.01' + sd] - Q['DEF-f_pinky.01' + sd]; b -= a * (a @ b); b /= np.linalg.norm(b); return np.stack([a, b, np.cross(a, b)], 1)
                D[i] = fr(H) @ fr(up).T
            elif base.startswith('DEF-f_') or base.startswith('DEF-thumb'):
                k = int(base[-1]); c = base[:-1] + str(k + 1) + sd; a, b = (up[c] - up[nm], H[c] - H[nm]) if k < 3 else (s.restR[i][:, 1], tails[nm] - H[nm]); D[i] = minrot(Dp @ a, b) @ Dp
            elif base == 'DEF-foot': a = H['DEF-toe' + sd] - H[nm]; b = up['DEF-toe' + sd] - up[nm]; y = np.arctan2(a[0], a[2]) - np.arctan2(b[0], b[2]); D[i] = np.array([[np.cos(y), 0, np.sin(y)], [0, 1, 0], [-np.sin(y), 0, np.cos(y)]])
            elif base == 'DEF-toe': D[i] = Dp
        s.D = D; s.restP = [None] * n
        for i, p in enumerate(s.par): s.restP[i] = H[s.names[i]].copy() if p < 0 else s.restP[p] + s.D[p].T @ (s.poseP[i] - s.poseP[p])
    def poseM(s): return np.array([M4(D, pp - D @ rp) for D, rp, pp in zip(s.D, s.restP, s.poseP)])
    def local(s, i): # bind pose, local translation and rotation as written to the file
        p = s.par[i]; R = s.restR[i] if p < 0 else s.restR[p].T @ s.restR[i]; t = s.restP[i] if p < 0 else s.restR[p].T @ (s.restP[i] - s.restP[p]); return t, mq(R)
    def clipM(s, clip, t): # bind mesh -> animated pose, 4x4 per joint, plus world matrices of the joints
        q, tr = s.u.sample(clip, t); G = []; out = []
        for i, nm in enumerate(s.names):
            p = s.par[i]; lt, lq = s.local(i); L = qm(lq)
            if nm in q: L = q[nm]
            if nm in ('DEF-hips', 'root') and nm in tr: lt = np.asarray(tr[nm], 'f8') * s.hipScale
            m = (G[p] if p >= 0 else np.eye(4)) @ M4(L, lt); G.append(m); out.append(m @ np.linalg.inv(M4(s.restR[i], s.restP[i])))
        return np.array(out), np.array(G)
def blend(M, W): return np.einsum('vj,jab->vab', W, M[:, :3, :])
def skin(v, W, M, n=None):
    A = blend(M, W); o = np.einsum('vab,vb->va', A[:, :, :3], v) + A[:, :, 3]
    if n is None: return o
    nn = np.einsum('vab,vb->va', A[:, :, :3], n); return o, nn / (np.linalg.norm(nn, axis=1)[:, None] + 1e-12)
def unskin(v, W, M): A = blend(M, W); return np.einsum('vab,vb->va', np.linalg.inv(A[:, :, :3]), v - A[:, :, 3])
def top4(W, k=4): W = np.where(W >= np.sort(W, 1)[:, -k][:, None], W, 0); return W / W.sum(1)[:, None]
def load(name):
    """-> rig, bind-pose body verts, quads, weights (verts x 53)"""
    d = np.load(f'{S}/{name}.base.npz'); nm = list(d['names']); h = dict(zip(nm, d['head'])); tl = dict(zip(nm, d['tail'])); u = ual(); up = {k: u.P[u.ix[k]] for k in u.names}; H = {k: h[v].copy() for k, v in JOINT.items()}; inv = {v: k for k, v in JOINT.items()}
    th = (H['DEF-thigh.L'] + H['DEF-thigh.R']) / 2; uth = (up['DEF-thigh.L'] + up['DEF-thigh.R']) / 2; nk, unk = H['DEF-neck'], up['DEF-neck']; k = (nk[1] - th[1]) / (unk[1] - uth[1]); sp = np.array([h[x] for x in ('pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01')]); sp = sp[np.argsort(sp[:, 1])]
    for j in ('DEF-hips', 'DEF-spine.001', 'DEF-spine.002', 'DEF-spine.003'): y = th[1] + (up[j][1] - uth[1]) * k; H[j] = np.array([0, y, np.interp(y, sp[:, 1], sp[:, 2]) * .6 + (th[2] + (up[j][2] - uth[2]) * k) * .4])
    for a in ('DEF-neck', 'DEF-head'): H[a][0] = 0
    r = Rig(H, {inv[n]: t for n, t in tl.items() if n in inv and n[-4:-2] == '03'}); W = np.zeros((len(d['v']), len(r.names)))
    for j, n in enumerate(nm): W[:, r.ix[inv.get(n, 'DEF-hips')]] += d['w'][:, j]
    W[W.sum(1) < 1e-6, r.ix['DEF-hips']] = 1; W /= W.sum(1)[:, None]; v = d['v']; B = d['body']; lut = np.full(len(v), -1); lut[B] = np.arange(len(B)); return r, unskin(v[B], W[B], r.poseM()), lut[d['f']], W[B], v[B]
if __name__ == '__main__':
    for n in ('husk', 'brute'):
        r, v, f, W, v0 = load(n); print(n, 'hipScale', round(r.hipScale, 3), v.min(0).round(3), v.max(0).round(3)); M, _ = r.clipM('Idle_Loop', 0)
        for k in ('hips', 'spine.003', 'neck', 'head', 'upper_arm.L', 'forearm.L', 'hand.L', 'thigh.L', 'shin.L', 'foot.L', 'toe.L'): i = r.ix['DEF-' + k]; print(k, r.restP[i].round(3), 'UAL', r.u.P[i].round(3))
