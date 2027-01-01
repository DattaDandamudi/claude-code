"""Hand shapes. Finger joints relative to the flat hand, 15 quaternions in rig.FN order. Curl is about each joint's own hinge, degrees."""
from rig import *
HANDS = {}
def shape(name, thumb, *f): # thumb (curl1, curl2, curl3, oppose, twist); each finger (curl1, curl2, curl3, spread + toward the thumb)
    for s in 'LR':
        sg = SG[s]; q = []
        ox = S.Q[jn('thumb.01', s)]; t = list(thumb) + [0] * (5 - len(thumb))
        for i in range(3):
            j = jn(f'thumb.0{i+1}', s); ax = rot(S.Q[j], X); d = axq(ax, t[i])
            if i == 0: d = qmul(axq(X, t[3] * 1.0), qmul(axq(Y, sg * t[4]), d)) # oppose: swing under the palm about the hand's long axis
            q.append(d)
        for fn, v in zip(('f_index', 'f_middle', 'f_ring', 'f_pinky'), f):
            for i in range(3): j = jn(f'{fn}.0{i+1}', s); d = axq(rot(S.Q[j], X), v[i]); q.append(qmul(axq(Y, -sg * (v[3] if len(v) > 3 else 0)), d) if i == 0 else d)
        HANDS.setdefault(name, {})[s] = np.concatenate(q)
def lib():
    def g(clip, t, s): q, h, r = S.sample(clip, [t]); return np.concatenate([qmul(qmul(S.Q[S.par[jn(n, s)]], q[0, jn(n, s)]), qinv(S.Q[jn(n, s)])) for n in FN])
    for nm, clip, t, s in (('ualgrip', 'Sword_Idle', 0, 'R'), ('fist', 'Punch_Jab', .2, 'R')):
        v = g(clip, t, s); HANDS[nm] = {s: v, MIR[s]: (v.reshape(-1, 4) * [1, -1, -1, 1]).reshape(-1)}
lib()
shape('flat', (0, 0, 0), (0, 0, 0), (0, 0, 0), (0, 0, 0), (0, 0, 0))
shape('grip', (18, 28, 34, 46, 0), (62, 78, 48, 2), (68, 82, 50), (72, 82, 50, -1), (74, 80, 48, -3))
shape('loose', (12, 20, 22, 40, 0), (48, 58, 36, 2), (56, 66, 40), (62, 70, 42, -1), (64, 70, 42, -4))
shape('open', (-8, 4, 4, 14, 8), (6, 10, 8, 6), (4, 8, 6, 1), (6, 10, 8, -4), (8, 14, 10, -10))
shape('splay', (-16, -4, 0, 6, 14), (-6, 10, 8, 11), (-8, 8, 6, 2), (-4, 12, 8, -7), (0, 16, 12, -16))
shape('claw', (4, 30, 34, 22, 8), (10, 52, 42, 9), (8, 56, 44, 2), (12, 54, 42, -6), (18, 50, 40, -13))
shape('dry', (2, 18, 26, 26, 2), (18, 38, 26, 7), (30, 46, 30, 1), (22, 58, 40, -5), (40, 34, 24, -10))
shape('relax', (4, 14, 14, 26, 4), (16, 24, 14, 5), (24, 30, 18, 1), (30, 34, 20, -3), (34, 36, 22, -8))
# hasta mudras: three fingers open, one meets the thumb
shape('m_agni', (16, 30, 18, 62, 0), (4, 8, 6, 5), (6, 10, 6, 1), (86, 78, 34, 0), (10, 14, 10, -9))
shape('m_varuna', (14, 26, 30, 92, 0), (4, 8, 6, 5), (6, 10, 6, 1), (12, 14, 10, -4), (62, 52, 26, 6))
shape('m_vayu', (20, 32, 20, 30, 0), (78, 88, 40, 0), (4, 8, 6, 2), (6, 10, 8, -3), (10, 14, 10, -9))
