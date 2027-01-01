"""The Universal Animation Library skeleton (Quaternius, CC0), its clips and its mannequin, plus rotation maths.
Character space everywhere: metres, Y up, facing +Z, the character's left is +X. Quaternions are x y z w.
A pose is stored as D: for every joint the rotation (in character space) away from the T-pose bind. D = identity is the T-pose, palms down."""
import json, os, numpy as np
SRC = '/opt/tools/ual/glTF/AnimationLibrary_Godot_Standard.gltf'
FPS = 30
# ---------------------------------------------------------------- rotations, all vectorised over leading axes
def nrm(v, e=1e-12): return v / (np.linalg.norm(v, axis=-1, keepdims=True) + e)
def q2m(q):
    q = nrm(np.asarray(q, float)); x, y, z, w = np.moveaxis(q, -1, 0); m = np.empty(q.shape[:-1] + (3, 3))
    m[..., 0, 0] = 1 - 2 * (y * y + z * z); m[..., 0, 1] = 2 * (x * y - z * w); m[..., 0, 2] = 2 * (x * z + y * w)
    m[..., 1, 0] = 2 * (x * y + z * w); m[..., 1, 1] = 1 - 2 * (x * x + z * z); m[..., 1, 2] = 2 * (y * z - x * w)
    m[..., 2, 0] = 2 * (x * z - y * w); m[..., 2, 1] = 2 * (y * z + x * w); m[..., 2, 2] = 1 - 2 * (x * x + y * y); return m
def m2q(m):
    m = np.asarray(m, float); t = np.stack([m[..., 0, 0] - m[..., 1, 1] - m[..., 2, 2], m[..., 1, 1] - m[..., 0, 0] - m[..., 2, 2], m[..., 2, 2] - m[..., 0, 0] - m[..., 1, 1], m[..., 0, 0] + m[..., 1, 1] + m[..., 2, 2]], -1)
    k = np.argmax(t, -1); s = np.sqrt(np.maximum(1 + np.take_along_axis(t, k[..., None], -1)[..., 0], 1e-12)) * 2; q = np.empty(m.shape[:-2] + (4,))
    a, b, c = m[..., 2, 1] - m[..., 1, 2], m[..., 0, 2] - m[..., 2, 0], m[..., 1, 0] - m[..., 0, 1]; d, e, f = m[..., 0, 1] + m[..., 1, 0], m[..., 0, 2] + m[..., 2, 0], m[..., 1, 2] + m[..., 2, 1]
    for i, v in enumerate(((s / 4, d / s, e / s, a / s), (d / s, s / 4, f / s, b / s), (e / s, f / s, s / 4, c / s), (a / s, b / s, c / s, s / 4))): q = np.where((k == i)[..., None], np.stack(v, -1), q)
    return nrm(np.where(q[..., 3:] < 0, -q, q))
def qmul(a, b):
    ax, ay, az, aw = np.moveaxis(np.asarray(a, float), -1, 0); bx, by, bz, bw = np.moveaxis(np.asarray(b, float), -1, 0)
    return np.stack([aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz], -1)
def qinv(q): return np.asarray(q, float) * np.array([-1, -1, -1, 1.])
def qlog(q): q = np.asarray(q, float); q = np.where(q[..., 3:] < 0, -q, q); s = np.linalg.norm(q[..., :3], axis=-1, keepdims=True); a = 2 * np.arctan2(s, q[..., 3:]); return q[..., :3] * np.where(s > 1e-9, a / np.maximum(s, 1e-9), 2.)
def qexp(v): v = np.asarray(v, float); a = np.linalg.norm(v, axis=-1, keepdims=True); return np.concatenate([v * np.where(a > 1e-9, np.sin(a / 2) / np.maximum(a, 1e-9), .5), np.cos(a / 2)], -1)
def qpow(q, k): return qexp(qlog(q) * np.asarray(k)[..., None] if np.ndim(k) else qlog(q) * k)
def slerp(a, b, k): return qmul(a, qpow(qmul(qinv(a), b), k))
def qalign(q): # sign continuity along axis 0
    q = np.array(q, float)
    for i in range(1, len(q)): s = np.sum(q[i] * q[i - 1], -1, keepdims=True); q[i] = np.where(s < 0, -q[i], q[i])
    return q
def axq(ax, deg): a = np.radians(np.asarray(deg, float)); ax = np.asarray(ax, float); return np.concatenate([ax * np.sin(a / 2)[..., None], np.cos(a / 2)[..., None]], -1)
X, Y, Z = np.eye(3)
def ypr(yaw, pitch=0., roll=0.): # yaw + turns to the character's left, pitch + leans forward, roll + leans to the character's right. Degrees
    return qmul(qmul(axq(Y, yaw), axq(X, pitch)), axq(Z, roll))
def to_ypr(q): m = q2m(q); p = np.arcsin(np.clip(-m[..., 1, 2], -1, 1)); return np.degrees(np.stack([np.arctan2(m[..., 0, 2], m[..., 2, 2]), p, np.arctan2(m[..., 1, 0], m[..., 1, 1])], -1))
def rot(q, v): q = np.asarray(q, float); v = np.asarray(v, float); t = 2 * np.cross(q[..., :3], v); return v + q[..., 3:] * t + np.cross(q[..., :3], t)
def arc(a, b): # shortest rotation taking unit a to unit b
    a, b = np.broadcast_arrays(nrm(np.asarray(a, float)), nrm(np.asarray(b, float))); c = np.sum(a * b, -1, keepdims=True); q = np.concatenate([np.cross(a, b), 1 + c], -1); return nrm(np.where(c < -.99999, np.concatenate([np.cross(a, [0.1, .9, .3]), 0 * c], -1), q))
def frame(a, b): # matrix with columns: a, b made perpendicular, their cross
    a = nrm(np.asarray(a, float)); b = np.asarray(b, float); b = nrm(b - a * np.sum(a * b, -1, keepdims=True)); return np.stack([a, b, np.cross(a, b)], -1)
# ---------------------------------------------------------------- skeleton
class Skeleton:
    def __init__(s, src=SRC):
        g = s.g = json.load(open(src)); s.buf = open(os.path.join(os.path.dirname(src), g['buffers'][0]['uri']), 'rb').read(); N = g['nodes']; ix = {n['name']: i for i, n in enumerate(N)}
        s.names, s.par, s.node = [], [], []
        def rec(i, p):
            k = len(s.names); s.names.append(N[i]['name']); s.par.append(p); s.node.append(i)
            for c in sorted(N[i].get('children', []), key=lambda c: N[c]['name']): rec(c, k)
        rec(ix['root'], -1); s.n = len(s.names); s.ix = {n: i for i, n in enumerate(s.names)}
        s.t = np.array([N[i].get('translation') or [0, 0, 0] for i in s.node], float); s.q = nrm(np.array([N[i].get('rotation') or [0, 0, 0, 1] for i in s.node], float))
        s.Q = np.empty((s.n, 4)); s.P = np.empty((s.n, 3))
        for i, p in enumerate(s.par): s.Q[i] = s.q[i] if p < 0 else qmul(s.Q[p], s.q[i]); s.P[i] = s.t[i] if p < 0 else s.P[p] + rot(s.Q[p], s.t[i])
        s.anims = {a['name']: a for a in g['animations']}
    def acc(s, i):
        a = s.g['accessors'][i]; v = s.g['bufferViews'][a['bufferView']]; n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[a['type']]; d = {5126: 'f4', 5125: 'u4', 5123: 'u2', 5121: 'u1'}[a['componentType']]
        o = v.get('byteOffset', 0) + a.get('byteOffset', 0); st = v.get('byteStride'); w = np.dtype(d).itemsize * n
        if st and st != w: return np.stack([np.frombuffer(s.buf, d, n, o + st * k) for k in range(a['count'])])
        return np.frombuffer(s.buf, d, a['count'] * n, o).reshape(-1, n)
    def dur(s, clip): return max(float(s.acc(m['input'])[-1, 0]) for m in s.anims[clip]['samplers'])
    def sample(s, clip, t):
        """local rotations (F, joints, 4), hips position in character space (F, 3), root position (F, 3)"""
        t = np.atleast_1d(np.asarray(t, float)); q = np.broadcast_to(s.q, (len(t), s.n, 4)).copy(); hp = np.broadcast_to(s.t[s.ix['DEF-hips']], (len(t), 3)).copy(); rp = np.zeros((len(t), 3)); a = s.anims[clip]
        for c in a['channels']:
            sm = a['samplers'][c['sampler']]; nm = s.g['nodes'][c['target']['node']]['name']; pth = c['target']['path']
            if pth == 'scale' or nm not in s.ix or (pth == 'translation' and nm not in ('DEF-hips', 'root')): continue
            T = s.acc(sm['input'])[:, 0].astype(float); V = s.acc(sm['output']).astype(float)
            if pth == 'rotation': V = qalign(V)
            j = np.clip(np.searchsorted(T, t, 'right') - 1, 0, max(0, len(T) - 2)); k = np.minimum(j + 1, len(T) - 1); u = np.clip((t - T[j]) / np.maximum(T[k] - T[j], 1e-9), 0, 1)[:, None]
            if sm.get('interpolation') == 'STEP': u = (u >= 1).astype(float)
            r = V[j] * (1 - u) + V[k] * u
            if pth == 'rotation': q[:, s.ix[nm]] = nrm(r)
            elif nm == 'root': rp = r
            else: hp = r
        return q, rot(s.q[0], hp), rp
    def fk(s, q, hip, root=None): # -> D (F, n, 4), P (F, n, 3). hip in character space
        F = len(q); Q = np.empty((F, s.n, 4)); P = np.empty((F, s.n, 3)); h = s.ix['DEF-hips']
        for i, p in enumerate(s.par):
            if p < 0: Q[:, i] = q[:, i]; P[:, i] = 0 if root is None else root
            else: Q[:, i] = qmul(Q[:, p], q[:, i]); P[:, i] = (P[:, 0] + hip) if i == h else P[:, p] + rot(Q[:, p], s.t[i])
        return nrm(qmul(Q, np.broadcast_to(qinv(s.Q), Q.shape))), P
    def local(s, D): # D -> local rotations
        Q = qmul(D, np.broadcast_to(s.Q, D.shape)); q = np.empty_like(Q)
        for i, p in enumerate(s.par): q[:, i] = Q[:, i] if p < 0 else qmul(qinv(Q[:, p]), Q[:, i])
        return nrm(q)
    def mesh(s):
        pr = s.g['meshes'][0]['primitives']; V, N, J, W, I, M = [], [], [], [], [], []; o = 0; sk = s.g['skins'][0]['joints']; lut = np.array([s.ix.get(s.g['nodes'][j]['name'], 0) for j in sk])
        for m, p in enumerate(pr):
            a = p['attributes']; v = s.acc(a['POSITION']); V.append(v); N.append(s.acc(a['NORMAL'])); J.append(lut[s.acc(a['JOINTS_0']).astype(int)]); w = s.acc(a['WEIGHTS_0']).astype(float); W.append(w / w.sum(1, keepdims=True)); i = s.acc(p['indices'])[:, 0].astype(int) + o; I.append(i.reshape(-1, 3)); M.append(np.full(len(I[-1]), m)); o += len(v)
        return dict(v=np.concatenate(V).astype(float), n=np.concatenate(N).astype(float), j=np.concatenate(J), w=np.concatenate(W), f=np.concatenate(I), m=np.concatenate(M))
S = Skeleton()
J = S.ix
def jn(n, s=None): return J[f'DEF-{n}' + (f'.{s}' if s else '')]
