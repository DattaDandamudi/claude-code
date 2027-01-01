"""Carnegie Mellon motion capture (terms and credit: docs/credits/animation.md), BVH conversion by B. Hahne, read into the channels of rig.py.
Frame 0 of every file is a T-pose facing +Z, the same bind the UAL skeleton has, so global rotations away from it carry over directly; limbs are matched by where wrists and ankles are."""
import os, sys
from rig import *
from scipy.ndimage import gaussian_filter1d
from hands import HANDS
BV = os.environ.get('CMU_BVH', os.path.expanduser('~/.cache/vajra/cmu-bvh'))
URL = 'https://raw.githubusercontent.com/una-dinosauria/cmu-mocap/master/data/%03d/%s.bvh'
def fetch(name):
    p = f'{BV}/{name}.bvh'
    if not os.path.exists(p): import urllib.request; os.makedirs(BV, exist_ok=True); open(p, 'wb').write(urllib.request.urlopen(URL % (int(name.split('_')[0]), name)).read())
    return p
def bvh(name):
    names, par, off, ch, st = [], [], [], [], []; cur = -1; end = False; f = open(fetch(name)); 
    for line in f:
        w = line.split()
        if not w: continue
        if w[0] in ('ROOT', 'JOINT'): names.append(w[1]); par.append(cur); off.append([0, 0, 0]); ch.append(0); st.append(cur); cur = len(names) - 1
        elif w[0] == 'End': end = True
        elif w[0] == '}':
            if end: end = False
            else: cur = st.pop()
        elif w[0] == 'OFFSET' and not end: off[cur] = [float(x) for x in w[1:4]]
        elif w[0] == 'CHANNELS': ch[cur] = int(w[1])
        elif w[0] == 'MOTION': break
    n = int(f.readline().split()[1]); dt = float(f.readline().split()[2]); A = np.array([l.split() for l in f.read().strip().split('\n')], float)
    return names, par, np.array(off), A, dt
def glob(names, par, off, A): # global rotations and positions. Channels are ZYX after the root position
    F = len(A); Q = np.zeros((F, len(names), 4)); P = np.zeros((F, len(names), 3)); k = 3; pos = A[:, :3]
    for i, p in enumerate(par): e = A[:, k:k + 3]; k += 3; q = qmul(qmul(axq(Z, e[:, 0]), axq(Y, e[:, 1])), axq(X, e[:, 2])); Q[:, i] = q if p < 0 else qmul(Q[:, p], q); P[:, i] = pos if p < 0 else P[:, p] + rot(Q[:, p], off[i])
    return Q, P
def load(name, a=0, b=None, fps=FPS, smooth_=.9, up=None):
    """channels of a capture at fps. a, b: seconds. World space: hips and feet travel."""
    names, par, off, A, dt = bvh(name); dt = 1 / 120.; A0 = A[:1]; A = A[1:]; A[:, 3:] = np.unwrap(np.radians(A[:, 3:]), axis=0) * 180 / np.pi; n = len(A); b = (n - 1) * dt if b is None else min(b, (n - 1) * dt); T = np.arange(a, b + 1e-6, 1 / fps); A = gaussian_filter1d(A, smooth_ * (120 / fps) / 2, axis=0) if smooth_ else A
    x = T / dt; i = np.minimum(x.astype(int), n - 2); u = (x - i)[:, None]; A = A[i] * (1 - u) + A[i + 1] * u; ix = {n_: i for i, n_ in enumerate(names)}; Q0, P0 = glob(names, par, off, A0); Q, P = glob(names, par, off, A); D = qalign(qmul(Q, qinv(Q0))); N = {'L': 'Left', 'R': 'Right'}; c = {}; F = len(Q)
    g = lambda n_: P[:, ix[n_]]; ln = lambda a_, b_: np.linalg.norm(P0[0, ix[a_]] - P0[0, ix[b_]]); leg = np.mean([ln(N[s] + 'UpLeg', N[s] + 'Leg') + ln(N[s] + 'Leg', N[s] + 'Foot') for s in 'LR']); k = B['L']['ll'] / leg; c['k'] = k
    hj = (g('LeftUpLeg') + g('RightUpLeg')) / 2; hQ = D[:, ix['Hips']]; cQ = D[:, ix['Spine1']]; hjt = (B['L']['p']['thigh'] + B['R']['p']['thigh']) / 2 - HIP0; c['hip'] = hj * k - rot(hQ, hjt); c['hipQ'] = hQ; c['chQ'] = qalign(qmul(qinv(hQ), cQ)); c['hdQ'] = D[:, ix['Head']]
    for s in 'LR':
        b_ = B[s]; sh, el, wr = g(N[s] + 'Arm'), g(N[s] + 'ForeArm'), g(N[s] + 'Hand'); al = ln(N[s] + 'Arm', N[s] + 'ForeArm') + ln(N[s] + 'ForeArm', N[s] + 'Hand'); v = wr - sh; r = np.linalg.norm(v, axis=-1, keepdims=True); c['ad' + s] = rot(qinv(cQ), v / r); c['ar' + s] = r / al; c['cl' + s] = np.zeros((F, 2))
        u_ = v / r; e = el - sh; e = e - u_ * np.sum(e * u_, -1, keepdims=True); m = np.linalg.norm(e, axis=-1, keepdims=True); hin = -rot(D[:, ix[N[s] + 'ForeArm']], Z); w = smooth((m / al - .03) / .08); pole = nrm(e / np.maximum(m, 1e-9) * w + hin * (1 - w)); c['ae' + s] = rot(qinv(cQ), pole)
        vv = nrm(pole - u_ * np.sum(pole * u_, -1, keepdims=True)); f0 = m2q(m2(frame(wr - el, -vv), HA[s][1].T)); c['hw' + s] = qalign(qmul(qinv(f0), D[:, ix[N[s] + 'Hand']])); c['fg' + s] = np.tile(HANDS['relax'][s], (F, 1))
        an, kn, hp = g(N[s] + 'Foot'), g(N[s] + 'Leg'), g(N[s] + 'UpLeg'); fq = D[:, ix[N[s] + 'Foot']]; c['_ank' + s] = an * k; c['fq' + s] = fq; c['ft' + s] = np.zeros((F, 1)); u_ = nrm(an - hp); e = kn - hp; e = e - u_ * np.sum(e * u_, -1, keepdims=True); m = np.linalg.norm(e, axis=-1, keepdims=True); hin = rot(D[:, ix[N[s] + 'UpLeg']], Z); w = smooth((m / leg - .02) / .05); c['kn' + s] = nrm(e / np.maximum(m, 1e-9) * w + hin * (1 - w))
    feet(c); return c
def feet(c):
    """level the soles: the captured foot angle has an unknown offset, found where the foot rests"""
    for s in 'LR':
        an = c['_ank' + s]; v = np.linalg.norm(np.gradient(an, 1 / FPS, axis=0), axis=-1); low = np.percentile(an[:, 1], 8); still = (an[:, 1] < low + .035) & (v < max(.25, np.percentile(v, 15))); fq = c['fq' + s]
        if still.sum() > 2: m = nrm(np.mean(rot(fq[still], Y), 0)); up_local = nrm(np.mean(rot(qinv(fq[still]), np.broadcast_to(Y, (still.sum(), 3))), 0)); fix = arc(Y, up_local); fq = qmul(fq, np.broadcast_to(fix, fq.shape)); c['fq' + s] = qalign(fq)
        c['_low' + s] = low; c['fp' + s] = an + rot(fq, B[s]['ft']) - [0, B[s]['toe0'][1], 0]
    y = min(np.percentile(c['fp' + s][:, 1], 10) for s in 'LR')
    for k in ('fpL', 'fpR', 'hip', '_ankL', '_ankR'): c[k] = c[k] - [0, y, 0]
def clean(c): return {k: v for k, v in c.items() if not k.startswith('_') and k != 'k'}
if __name__ == '__main__':
    import view
    for a in sys.argv[1:]:
        p = a.split(':'); c = load(p[0], float(p[1]) if len(p) > 1 else 0, float(p[2]) if len(p) > 2 else None); n = int(p[3]) if len(p) > 3 else 10; o = clean(c); F = len(o['hip'])
        mid = o['hip'] * [1, 0, 1]; mid = gaussian_filter1d(mid, 8, axis=0, mode='nearest'); 
        for k in ('hip', 'fpL', 'fpR'): o[k] = o[k] - mid
        D, P, i = solve(o, False); print(view.sheet(p[0], D, P, n=n, wpn=None, size=(165, 200), out=f'{view.TMP}/sheets/m_{p[0]}.png', views=('front', 'side')), F / 30)
