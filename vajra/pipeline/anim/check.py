"""Numbers that keep a clip honest: joint limits, planted feet that slide, soles under the ground, hands inside the body, weapon through the head."""
from keys import *
def seg(a, b, p): d = b - a; u = np.clip(np.sum((p - a) * d, -1, keepdims=True) / np.maximum(np.sum(d * d, -1, keepdims=True), 1e-9), 0, 1); return np.linalg.norm(p - a - d * u, axis=-1)
def soles(D, P): # lowest points: toe tip, ball, heel, per side (F, 3, 3)
    o = {}
    for s in 'LR': b = B[s]; i, j = jn('foot', s), jn('toe', s); h = P[:, i] + rot(D[:, i], b['heel'] - b['p']['foot']); ball = P[:, j] + rot(D[:, j], np.array([0, -b['toe0'][1], 0.])); tip = P[:, j] + rot(D[:, j], np.array([0, -b['toe0'][1], .085])); o[s] = np.stack([h, ball, tip], 1)
    return o
def weapon_line(D, P, tip=.7, s='R'): h = jn('hand', s); q = qmul(D[:, h], S.Q[h]); g = P[:, h] + rot(q, [0, .085, .01]); ax = rot(D[:, h], Z); return g, g + ax * tip
def report(name, D, P, tr=None, info=None, loop=False, wpn=True, quiet=False):
    out = []; tr = np.zeros((len(D), 3)) if tr is None else tr; W = P + tr[:, None]
    for s in 'LR':
        v1 = nrm(P[:, jn('forearm', s)] - P[:, jn('upper_arm', s)]); v2 = nrm(P[:, jn('hand', s)] - P[:, jn('forearm', s)]); el = np.degrees(np.arccos(np.clip(np.sum(v1 * v2, -1), -1, 1))); v1 = nrm(P[:, jn('shin', s)] - P[:, jn('thigh', s)]); v2 = nrm(P[:, jn('foot', s)] - P[:, jn('shin', s)]); kn = np.degrees(np.arccos(np.clip(np.sum(v1 * v2, -1), -1, 1))); so = soles(D, W)[s]; low = so[..., 1].min(1)
        c = extract(D, P) if s == 'L' else c; w = wrist(c, s); d = {'arm': seg(P[:, jn('spine.001')], P[:, jn('spine.003')] + rot(D[:, CH], [0, .1, .02]), P[:, jn('hand', s)]), 'fore': seg(P[:, jn('spine.001')], P[:, jn('spine.003')] + rot(D[:, CH], [0, .1, .02]), P[:, jn('forearm', s)])}
        planted = (so[:-1, :, 1] < .012) & (so[1:, :, 1] < .012); sl = np.linalg.norm(np.diff(so[..., [0, 2]], axis=0), axis=-1) * FPS; sl = np.where(planted, sl, 99).min(1); sl = sl[sl < 90]
        out.append(f'{s}: elbow {el.min():.0f}-{el.max():.0f} knee {kn.min():.0f}-{kn.max():.0f} wrist f{w[:,0].min():.0f}..{w[:,0].max():.0f} d{w[:,1].min():.0f}..{w[:,1].max():.0f} p{w[:,2].min():.0f}..{w[:,2].max():.0f} handbody {d["arm"].min():.2f} sole {low.min()*100:.1f}cm slide {sl.max() if len(sl) else 0:.2f}m/s' + (f' miss {info["miss"+s].max()*100:.1f}' if info else ''))
    an = np.degrees(np.arccos(np.clip(np.abs(np.sum(D[1:] * D[:-1], -1)), 0, 1))) * 2 * FPS; main = [jn(n) for n in ('hips', 'spine.003', 'head')] + [jn(n, s) for n in ('upper_arm', 'forearm', 'hand', 'thigh', 'shin', 'foot') for s in 'LR']; acc = np.abs(np.diff(an[:, main], axis=0)).max(0) * FPS; k = np.argmax(acc)
    if loop: e = np.degrees(2 * np.arccos(np.clip(np.abs(np.sum(D[0] * D[-1], -1)), 0, 1))).max(); out.append(f'loop gap {e:.2f} deg {np.linalg.norm(P[0] - P[-1], axis=-1).max()*100:.2f} cm')
    if wpn: g, t = weapon_line(D, P); hd = P[:, HD] + rot(D[:, HD], [0, .11, .03]); dd = np.min([np.linalg.norm(g + (t - g) * u - hd, axis=-1) for u in np.linspace(0, 1, 9)], 0); sp = np.linalg.norm(np.diff(t + tr, axis=0), axis=-1) * FPS; out.append(f'weapon: head gap {dd.min():.2f}@{dd.argmin()/FPS:.2f} tip low {t[:,1].min():.2f} tip speed max {sp.max():.1f}@{sp.argmax()/FPS:.2f}: ' + ' '.join(f'{x:.0f}' for x in sp))
    if not quiet: print(f'== {name} {(len(D)-1)/FPS:.2f}s'); [print('  ', o) for o in out]
    return out
