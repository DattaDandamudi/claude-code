"""The UAL skeleton fitted to Arani. Everything here is Z up, facing -Y, metres (Blender space); export.py turns it into glTF space.
Rest rotations are the library's own. The body was modelled in a relaxed A pose, so that pose is described as a pose of the skeleton (D per bone) and the
bind-pose mesh is found by inverting the linear blend: in game, whenever the limbs come near the modelled pose, skinning returns exactly the modelled shape."""
import json, base64, numpy as np
from cfg import *
Y2Z = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], 'f8')
def qm(q): x, y, z, w = np.asarray(q, 'f8') / np.linalg.norm(q); return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
def mq(m): # rotation matrix -> xyzw
    K = np.array([[m[0, 0] - m[1, 1] - m[2, 2], 0, 0, 0], [m[0, 1] + m[1, 0], m[1, 1] - m[0, 0] - m[2, 2], 0, 0], [m[0, 2] + m[2, 0], m[1, 2] + m[2, 1], m[2, 2] - m[0, 0] - m[1, 1], 0], [m[2, 1] - m[1, 2], m[0, 2] - m[2, 0], m[1, 0] - m[0, 1], m[0, 0] + m[1, 1] + m[2, 2]]]) / 3; w, V = np.linalg.eigh(K); q = V[:, np.argmax(w)]; return q if q[3] >= 0 else -q
def minrot(a, b):
    a = a / np.linalg.norm(a); b = b / np.linalg.norm(b); c = float(a @ b); v = np.cross(a, b)
    if c < -.99999: raise ValueError('opposite')
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]]); return np.eye(3) + K + K @ K / (1 + c)
def M4(R, t): m = np.eye(4); m[:3, :3] = R; m[:3, 3] = t; return m
class Ual:
    def __init__(s):
        g = s.g = json.load(open(UAL)); s.buf = open(os.path.join(os.path.dirname(UAL), g['buffers'][0]['uri']), 'rb').read(); N = s.nodes = g['nodes']; par = {c: i for i, n in enumerate(N) for c in n.get('children', [])}
        root = next(i for i, n in enumerate(N) if n['name'] == 'root'); s.names = []; s.par = []; s.t = []; s.q = []
        def rec(i, p): k = len(s.names); s.names.append(N[i]['name']); s.par.append(p); s.t.append(N[i].get('translation', [0, 0, 0])); s.q.append(N[i].get('rotation', [0, 0, 0, 1])); [rec(c, k) for c in sorted(N[i].get('children', []), key=lambda c: N[c]['name'])]
        rec(root, -1); s.ix = {n: i for i, n in enumerate(s.names)}; s.R, s.P = [], []
        for i, p in enumerate(s.par): R = qm(s.q[i]); s.R.append(R if p < 0 else s.R[p] @ R); s.P.append(np.array(s.t[i], 'f8') if p < 0 else s.P[p] + s.R[p] @ np.array(s.t[i], 'f8'))
        s.R = [Y2Z @ r for r in s.R]; s.P = [Y2Z @ p for p in s.P]; s.anim = {a['name']: a for a in g['animations']}
    def acc(s, i): a = s.g['accessors'][i]; v = s.g['bufferViews'][a['bufferView']]; n = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}[a['type']]; assert a['componentType'] == 5126; return np.frombuffer(s.buf, 'f4', a['count'] * n, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, n)
    def sample(s, clip, t): # local rotations (matrices) and hips/root translation at time t
        a = s.anim[clip]; q = {}; tr = {}
        for c in a['channels']:
            sm = a['samplers'][c['sampler']]; T = s.acc(sm['input'])[:, 0]; X = s.acc(sm['output']); nm = s.nodes[c['target']['node']]['name']; pth = c['target']['path']
            if pth == 'scale': continue
            tt = T[0] + (t - T[0]) % max(1e-6, T[-1] - T[0]) if t > T[-1] else t; j = int(np.clip(np.searchsorted(T, tt) - 1, 0, max(0, len(T) - 2))); k = min(j + 1, len(T) - 1); u = 0 if T[k] == T[j] else np.clip((tt - T[j]) / (T[k] - T[j]), 0, 1); A, B = X[j], X[k]
            if pth == 'rotation': B = -B if A @ B < 0 else B; q[nm] = qm(A * (1 - u) + B * u)
            else: tr[nm] = A * (1 - u) + B * u
        return q, tr
    def dur(s, clip): a = s.anim[clip]; return max(float(s.acc(m['input'])[-1, 0]) for m in a['samplers'])
_U = None
def ual():
    global _U; _U = _U or Ual(); return _U
class Rig:
    """joints: names, par, restR, restP (bind), D (global delta rotation rest -> modelled pose), poseP (joint in modelled pose)"""
    def __init__(s, d):
        u = s.u = ual(); g = {n: p for n, p in zip(d['game_engine_names'], d['game_engine_head'])}; df = {n: p for n, p in zip(d['default_names'], d['default_head'])}; gt = {n: p for n, p in zip(d['game_engine_names'], d['game_engine_tail'])}
        s.names = list(u.names); s.par = list(u.par); s.ix = dict(u.ix); s.restR = [r.copy() for r in u.R]; n = len(s.names); H = {k: g[v].copy() for k, v in JOINT.items()}; H['root'] = np.zeros(3)
        up = {k: u.P[u.ix[k]] for k in u.names}
        # torso joints: keep the library's proportions between hip line and neck so lean and twist pivot where the animators expected
        th = (H['DEF-thigh.L'] + H['DEF-thigh.R']) / 2; uth = (up['DEF-thigh.L'] + up['DEF-thigh.R']) / 2; nk = H['DEF-neck']; unk = up['DEF-neck']; k = (nk[2] - th[2]) / (unk[2] - uth[2]); sp = np.array([df[x] for x in ('root', 'spine05', 'spine04', 'spine03', 'spine02', 'spine01', 'neck01')]); sp = sp[np.argsort(sp[:, 2])]
        for j in ('DEF-hips', 'DEF-spine.001', 'DEF-spine.002', 'DEF-spine.003'): z = th[2] + (up[j][2] - uth[2]) * k; y = np.interp(z, sp[:, 2], sp[:, 1]); H[j] = np.array([0, y * .6 + (th[1] + (up[j][1] - uth[1]) * k) * .4, z])
        for a in ('DEF-neck', 'DEF-head'): H[a][0] = 0
        s.hipScale = (H['DEF-hips'][2]) / up['DEF-hips'][2]; s.poseP = [H[x] for x in s.names]; D = [np.eye(3)] * n
        kids = {'DEF-upper_arm': 'DEF-forearm', 'DEF-forearm': 'DEF-hand', 'DEF-thigh': 'DEF-shin', 'DEF-shin': 'DEF-foot'}
        for i, nm in enumerate(s.names):
            p = s.par[i]; Dp = D[p] if p >= 0 else np.eye(3); base = nm[:-2] if nm[-2:] in ('.L', '.R') else nm; sd = nm[-2:]
            if base in kids: c = kids[base] + sd; D[i] = minrot(Dp @ (up[c] - up[nm]), H[c] - H[nm]) @ Dp
            elif base == 'DEF-hand':
                def fr(Q): a = Q['DEF-f_middle.01' + sd] * .5 + Q['DEF-f_ring.01' + sd] * .5 - Q[nm]; a /= np.linalg.norm(a); b = Q['DEF-f_index.01' + sd] - Q['DEF-f_pinky.01' + sd]; b -= a * (a @ b); b /= np.linalg.norm(b); return np.stack([a, b, np.cross(a, b)], 1)
                D[i] = fr(H) @ fr(up).T; tw = D[i] @ Dp.T; s.wrist = float(np.degrees(np.arccos(np.clip((np.trace(tw) - 1) / 2, -1, 1))))
            elif base.startswith('DEF-f_') or base.startswith('DEF-thumb'):
                k = int(base[-1]); c = base[:-1] + str(k + 1) + sd
                if k < 3: a, b = up[c] - up[nm], H[c] - H[nm]
                else: a, b = s.restR[i][:, 1], gt[JOINT[nm]] - H[nm]
                D[i] = minrot(Dp @ a, b) @ Dp
            elif base in ('DEF-foot', 'DEF-toe'):
                if base == 'DEF-foot': a = H['DEF-toe' + sd] - H[nm]; b = up['DEF-toe' + sd] - up[nm]; yaw = np.arctan2(a[0], -a[1]) - np.arctan2(b[0], -b[1]); D[i] = np.array([[np.cos(yaw), -np.sin(yaw), 0], [np.sin(yaw), np.cos(yaw), 0], [0, 0, 1]])
                else: D[i] = Dp
        s.D = D; s.restP = [None] * n
        for i, p in enumerate(s.par): s.restP[i] = H[s.names[i]].copy() if p < 0 else s.restP[p] + s.D[p].T @ (s.poseP[i] - s.poseP[p])
    def add(s, name, parent, posed, R=None): # extra joint given in the modelled pose; R = rest rotation in modelled pose (columns x y z), y along the chain
        p = s.ix[parent]; s.ix[name] = len(s.names); s.names.append(name); s.par.append(p); s.poseP.append(np.asarray(posed, 'f8')); s.D.append(s.D[p]); s.restP.append(s.restP[p] + s.D[p].T @ (s.poseP[-1] - s.poseP[p])); s.restR.append(s.D[p].T @ (np.eye(3) if R is None else np.asarray(R, 'f8'))); return s.ix[name]
    def poseM(s): # rest mesh -> modelled pose, 4x4 per joint
        return np.array([M4(D, pp - D @ rp) for D, rp, pp in zip(s.D, s.restP, s.poseP)])
    def clipM(s, clip, t, chains=None): # rest mesh -> animated pose
        q, tr = s.u.sample(clip, t); G = []; out = []
        for i, nm in enumerate(s.names):
            p = s.par[i]; L = (s.restR[p].T @ s.restR[i]) if p >= 0 else Y2Z.T @ s.restR[i]; lt = s.restR[p].T @ (s.restP[i] - s.restP[p]) if p >= 0 else Y2Z.T @ s.restP[i]
            if nm in q: L = q[nm]
            if nm in ('DEF-hips', 'root') and nm in tr: lt = np.asarray(tr[nm], 'f8') * s.hipScale
            m = (G[p] if p >= 0 else M4(Y2Z, np.zeros(3))) @ M4(L, lt); G.append(m); out.append(m @ np.linalg.inv(M4(s.restR[i], s.restP[i])))
        return np.array(out)
def blend(M, W): return np.einsum('vj,jab->vab', W, M[:, :3, :])
def skin(v, W, M, n=None):
    A = blend(M, W); o = np.einsum('vab,vb->va', A[:, :, :3], v) + A[:, :, 3]
    if n is None: return o
    nn = np.einsum('vab,vb->va', A[:, :, :3], n); return o, nn / (np.linalg.norm(nn, axis=1)[:, None] + 1e-12)
def unskin(v, W, M, n=None): # exact inverse of the linear blend
    A = blend(M, W); I = np.linalg.inv(A[:, :, :3]); o = np.einsum('vab,vb->va', I, v - A[:, :, 3])
    if n is None: return o
    nn = np.einsum('vba,vb->va', A[:, :, :3], n); return o, nn / (np.linalg.norm(nn, axis=1)[:, None] + 1e-12) # inverse transpose of I = A^T
def top4(W, k=4): W = np.where(W >= np.sort(W, 1)[:, -k][:, None], W, 0); return W / W.sum(1)[:, None]
def body_weights(d, rig): # MakeHuman "game_engine" weights renamed to UAL joints
    nm = list(d['game_engine_names']); G = d['game_engine_w'].astype('f8'); W = np.zeros((len(G), len(rig.names)))
    inv = {v: k for k, v in JOINT.items()}
    for j, n in enumerate(nm): W[:, rig.ix[inv.get(n, 'root' if n == 'Root' else n)]] += G[:, j]
    W[:, rig.ix['root']] = 0; s = W.sum(1); W[s < 1e-6, rig.ix['DEF-hips']] = 1; return W / W.sum(1)[:, None]
