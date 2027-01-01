"""The control rig. A clip is a dict of channels (F frames each); solve() turns it into the pose of every joint, extract() is its inverse, so hand keys,
motion capture and library clips all live in the same space and can be layered.
  hip   3  hips joint position, character space          hipQ 4  hips rotation                 chQ 4  chest relative to hips          hdQ 4  head, character space
  s1Q s2Q nkQ  optional: how the lower spine and neck differ from an even spread
  per side s = R, L:
  ad{s} 3  direction shoulder -> wrist in the chest's frame      ar{s} 1  distance / arm length     ae{s} 3  where the elbow points, chest frame
  hw{s} 4  hand relative to the forearm (about half of its twist goes to the forearm)               cl{s} 2  extra clavicle lift and reach, degrees
  fp{s} 3  toe joint position, y = height above its resting height   fq{s} 4  foot rotation   ft{s} 1  toes bent up relative to the foot, degrees   kn{s} 3  where the knee points
  fg{s} 60 finger joints relative to the flat hand"""
from ual import *
SG = {'L': 1., 'R': -1.}; FN = [f'{f}.0{i}' for f in ('thumb', 'f_index', 'f_middle', 'f_ring', 'f_pinky') for i in (1, 2, 3)]
HIP0 = S.P[J['DEF-hips']].copy(); CH = jn('spine.003'); HD = jn('head'); TW = .5
B = {}
for s in 'LR':
    p = {k: S.P[jn(k, s)] for k in ('shoulder', 'upper_arm', 'forearm', 'hand', 'thigh', 'shin', 'foot', 'toe')}
    B[s] = dict(p=p, clav=p['upper_arm'] - p['shoulder'], ua=p['forearm'] - p['upper_arm'], fa=p['hand'] - p['forearm'], th=p['shin'] - p['thigh'], sh=p['foot'] - p['shin'], ft=p['toe'] - p['foot'],
                hinge=np.array([0, -SG[s], 0]), sw=p['upper_arm'] - S.P[CH])
    b = B[s]; b['la'] = np.linalg.norm(b['ua']) + np.linalg.norm(b['fa']); b['ll'] = np.linalg.norm(b['th']) + np.linalg.norm(b['sh']); b['heel'] = np.array([b['p']['foot'][0], 0, b['p']['foot'][2] - .055]); b['toe0'] = b['p']['toe']
# hinge frames of the bind pose: first column along the bone, second the side the joint bends to
HA = {s: (frame(B[s]['ua'], Z), frame(B[s]['fa'], Z)) for s in 'LR'}; HL = (frame(B['L']['th'], Z), frame(B['L']['sh'], Z))
def m2(a, b): return np.einsum('...ab,...bc->...ac', a, b)
def smooth(x): x = np.clip(x, 0, 1); return x * x * (3 - 2 * x)
def auto_clav(ad, s): # degrees: lift with the arm, reach with the arm
    sg = SG[s]; x, y, z = ad[..., 0] * sg, ad[..., 1], ad[..., 2]; el = np.degrees(np.arcsin(np.clip(y, -1, 1)))
    lift = 30 * smooth((el + 45) / 125) ** 1.15; reach = 16 * np.clip(z, -.8, 1) * np.sqrt(np.clip(1 - .6 * y * y, 0, 1)) + 14 * np.clip(-x, 0, 1); return np.stack([lift, reach], -1)
def clavQ(cl, s): sg = SG[s]; return qmul(axq(Z, sg * cl[..., 0]), axq(Y, -sg * cl[..., 1]))
def two_bone(a, l1, l2, tgt, pole): # -> mid joint, target actually reached
    d = tgt - a; L_ = np.linalg.norm(d, axis=-1, keepdims=True); D = np.clip(L_, abs(l1 - l2) + .02, (l1 + l2) * .9985); u = d / np.maximum(L_, 1e-9); v = nrm(pole - u * np.sum(pole * u, -1, keepdims=True)); x = (l1 * l1 - l2 * l2 + D * D) / (2 * D); h = np.sqrt(np.maximum(l1 * l1 - x * x, 0)); return a + u * x + v * h, a + u * D, v
def solve(c, autoheel=True):
    """channels -> D (F, n, 4), P (F, n, 3), info"""
    F = len(c['hip']); D = np.zeros((F, S.n, 4)); D[..., 3] = 1; P = np.zeros((F, S.n, 3)); info = {}
    hQ = nrm(c['hipQ']); cr = nrm(c['chQ']); D[:, J['DEF-hips']] = hQ; P[:, J['DEF-hips']] = c['hip']; q1, q2 = qmul(hQ, qpow(cr, .3)), qmul(hQ, qpow(cr, .65)); cQ = qmul(hQ, cr); q1, q2 = (qmul(q, nrm(c[k])) if k in c else q for q, k in ((q1, 's1Q'), (q2, 's2Q')))
    for n, q in (('spine.001', q1), ('spine.002', q2), ('spine.003', cQ)): D[:, jn(n)] = q
    hd = nrm(c['hdQ']); nk = slerp(cQ, hd, .5); nk = qmul(nk, nrm(c['nkQ'])) if 'nkQ' in c else nk; D[:, jn('neck')] = nk; D[:, HD] = hd
    def child(i): p = S.par[i]; P[:, i] = P[:, p] + rot(D[:, p], S.P[i] - S.P[p])
    for n in ('spine.001', 'spine.002', 'spine.003', 'neck', 'head'): child(jn(n))
    for s in 'LR':
        b = B[s]; i = jn('shoulder', s); child(i); ad = nrm(c['ad' + s]); cl = auto_clav(ad, s) + c['cl' + s]; D[:, i] = qmul(cQ, clavQ(cl, s)); iu, if_, ih = jn('upper_arm', s), jn('forearm', s), jn('hand', s); child(iu)
        W = P[:, CH] + rot(cQ, b['sw'] + ad * c['ar' + s] * b['la']); E, W, v = two_bone(P[:, iu], np.linalg.norm(b['ua']), np.linalg.norm(b['fa']), W, rot(cQ, c['ae' + s]))
        D[:, iu] = m2q(m2(frame(E - P[:, iu], -v), HA[s][0].T)); f0 = m2q(m2(frame(W - E, -v), HA[s][1].T)); hw = nrm(c['hw' + s]); ax = nrm(b['fa']); tw = np.concatenate([ax * np.sum(hw[:, :3] * ax, -1, keepdims=True), hw[:, 3:]], -1); tw = nrm(tw); D[:, if_] = qmul(f0, qpow(tw, TW)); D[:, ih] = qmul(f0, hw); P[:, if_] = E; P[:, ih] = W; info['f0' + s] = f0
        for k, n in enumerate(FN): j = jn(n, s); D[:, j] = qmul(D[:, S.par[j]], nrm(c['fg' + s][:, 4 * k:4 * k + 4])); child(j)
        it, ik, ia, io = jn('thigh', s), jn('shin', s), jn('foot', s), jn('toe', s); child(it); fq = nrm(c['fq' + s]); tp = c['fp' + s] + [0, b['toe0'][1], 0]; ft = c['ft' + s][:, 0].copy(); l1, l2 = np.linalg.norm(b['th']), np.linalg.norm(b['sh'])
        if autoheel: # the leg cannot reach: peel the heel off the ground instead of lifting the foot
            lim = (l1 + l2) * .992; lo, hi = np.zeros(F), np.full(F, 55.)
            def far(a): return np.linalg.norm(tp + rot(qmul(fq, axq(X, a)), -b['ft']) - P[:, it], axis=-1)
            need = far(lo) > lim
            if need.any():
                for _ in range(12): m = (lo + hi) / 2; f = far(m) > lim; lo = np.where(f, m, lo); hi = np.where(f, hi, m)
                add = np.where(need, hi, 0); fq = qmul(fq, axq(X, add)); ft = ft + add; info['heel' + s] = add
        A = tp + rot(fq, -b['ft']); K, A2, v = two_bone(P[:, it], l1, l2, A, c['kn' + s]); D[:, it] = m2q(m2(frame(K - P[:, it], v), HL[0].T)); D[:, ik] = m2q(m2(frame(A2 - K, v), HL[1].T)); D[:, ia] = fq; D[:, io] = qmul(fq, axq(X, -ft)); P[:, ik] = K; P[:, ia] = A2; child(io); info['miss' + s] = np.linalg.norm(A2 - A, axis=-1)
    return D, P, info
def extract(D, P):
    """any pose -> channels. Exact for hips, chest, head, wrists, hands, feet, toes and fingers; elbows and knees keep their plane."""
    c = {'hip': P[:, J['DEF-hips']].copy(), 'hipQ': qalign(D[:, J['DEF-hips']]), 'chQ': qalign(qmul(qinv(D[:, J['DEF-hips']]), D[:, CH])), 'hdQ': qalign(D[:, HD])}; cQ = D[:, CH]; hQ = D[:, J['DEF-hips']]; c['s1Q'], c['s2Q'] = (qalign(qmul(qinv(qmul(hQ, qpow(c['chQ'], k))), D[:, jn(n)])) for k, n in ((.3, 'spine.001'), (.65, 'spine.002'))); c['nkQ'] = qalign(qmul(qinv(slerp(cQ, D[:, HD], .5)), D[:, jn('neck')]))
    for s in 'LR':
        b = B[s]; iu, if_, ih = jn('upper_arm', s), jn('forearm', s), jn('hand', s); w = rot(qinv(cQ), P[:, ih] - P[:, CH]) - b['sw']; r = np.linalg.norm(w, axis=-1, keepdims=True); c['ad' + s] = w / r; c['ar' + s] = r / b['la']
        cl = qmul(qinv(cQ), D[:, jn('shoulder', s)]); d = rot(cl, b['clav']); d0 = b['clav']; sg = SG[s]; lift = np.degrees(np.arcsin(np.clip(d[:, 1] / np.linalg.norm(d0), -1, 1)) - np.arcsin(d0[1] / np.linalg.norm(d0))); reach = np.degrees(np.arctan2(d[:, 2], d[:, 0] * sg) - np.arctan2(d0[2], d0[0] * sg)); c['cl' + s] = np.stack([lift, reach], -1) - auto_clav(c['ad' + s], s)
        a, e, h = P[:, iu], P[:, if_], P[:, ih]; u = nrm(h - a); v = e - a - u * np.sum((e - a) * u, -1, keepdims=True); hin = -q2m(D[:, iu]) @ HA[s][0][:, 1]; k = np.linalg.norm(v, axis=-1, keepdims=True); w = smooth((k - .015) / .05); pole = nrm(v / np.maximum(k, 1e-9) * w + hin * (1 - w)); c['ae' + s] = rot(qinv(cQ), pole)
        vv = nrm(pole - u * np.sum(pole * u, -1, keepdims=True)); f0 = m2q(m2(frame(h - e, -vv), HA[s][1].T)); c['hw' + s] = qalign(qmul(qinv(f0), D[:, ih])); c['fg' + s] = np.concatenate([qalign(qmul(qinv(D[:, S.par[jn(n, s)]]), D[:, jn(n, s)])) for n in FN], -1)
        ia, io = jn('foot', s), jn('toe', s); c['fq' + s] = qalign(D[:, ia]); c['fp' + s] = P[:, io] - [0, b['toe0'][1], 0]; t = qlog(qmul(qinv(D[:, ia]), D[:, io])); c['ft' + s] = -np.degrees(t[:, :1]); a, e, h = P[:, jn('thigh', s)], P[:, jn('shin', s)], P[:, ia]; u = nrm(h - a); v = e - a - u * np.sum((e - a) * u, -1, keepdims=True); k = np.linalg.norm(v, axis=-1, keepdims=True); w = smooth((k - .01) / .05); c['kn' + s] = nrm(v / np.maximum(k, 1e-9) * w + (q2m(D[:, jn('thigh', s)]) @ HL[0][:, 1]) * (1 - w))
    return c
def copy(c): return {k: v.copy() for k, v in c.items()}
QK = {'hipQ', 'chQ', 'hdQ', 's1Q', 's2Q', 'nkQ', 'hwL', 'hwR', 'fqL', 'fqR'}
def take(c, i): return {k: v[i] for k, v in c.items()}
MIR = {'L': 'R', 'R': 'L'}
def mirror(c): # swap left and right
    o = {}
    for k, v in c.items():
        kk = k[:-1] + MIR[k[-1]] if k[-1] in MIR else k; v = v.copy()
        if k in QK: v = v * [1, -1, -1, 1]
        elif k.startswith('fg'): v = v.reshape(len(v), -1, 4) * [1, -1, -1, 1]; v = v.reshape(len(v), -1)
        elif v.shape[-1] == 3: v = v * [-1, 1, 1]
        o[kk] = v
    return o
def wrist(c, s): # degrees: flex (palm +), deviation (thumb side +), pronation from neutral (palm down +)
    hw = nrm(c['hw' + s]); ax = nrm(B[s]['fa']); tw = nrm(np.concatenate([ax * np.sum(hw[..., :3] * ax, -1, keepdims=True), hw[..., 3:]], -1)); sw = qlog(qmul(qinv(tw), hw)); sg = SG[s]; t = qlog(tw) @ ax; return np.degrees(np.stack([-sg * sw[..., 2], -sg * sw[..., 1], sg * t], -1))
def wristQ(flex, dev, pron, s): sg = SG[s]; return qmul(axq(nrm(B[s]['fa']), np.asarray(pron, float) * sg), qexp(np.radians(np.stack([0 * np.asarray(flex, float), -sg * np.asarray(dev, float), -sg * np.asarray(flex, float)], -1))))
