"""Getting about: captured gaits, evened out, soles locked, the weapon arm quietened; strafes are the same run with the legs turned under the trunk."""
from reg import *
from capture import *
from functools import lru_cache
@lru_cache(None)
def _run(name='127_07', a=.28, b=.88, F=18, w=.5):
    c, d = cycle(name, a, b, F); v = np.array([0, 0, d]); c = sym(c, v, w); return c, v
def run(**k): c, v = _run(**k); return copy(c), v.copy()
def calm_arm(c, s, mean, gain, r, rg=.5, elbow=None): # keep the swing, change where it hangs
    a = c['ad' + s]; m = nrm(a[:-1].mean(0)); mean = np.array(mean) * [SG[s], 1, 1]; c['ad' + s] = nrm(nrm(mean) + gain * (a - m)); q = c['ar' + s]; c['ar' + s] = r + rg * (q - q[:-1].mean()); return c
def level(c, pitch=0., keep=.35): # eyes ahead: the head gives up most of what the body does
    e = to_ypr(c['hdQ']); m = e[:-1].mean(0); c['hdQ'] = qalign(ypr((e[:, 0] - m[0]) * keep, pitch + (e[:, 1] - m[1]) * keep, (e[:, 2] - m[2]) * keep)); return c
def loopclip(name, c, v, ev=None, wpn='vajra', lim=.03, slow=1.2, on=None, lock=True, lift=0.):
    F = len(c['hip']) - 1
    if lock: footlock(c, v, True, on, lim=lim, slow=slow, lift=lift)
    soles_up(c)
    tr = np.arange(F + 1)[:, None] / F * v; return Cap(name, c, True, tr, wpn, dict(gait=True, **(ev or {})))
@clip
def Run_Fwd():
    c, v = run(); level(c, 4); hands(c, 'grip', 'loose'); calm_arm(c, 'R', (.32, -.9, .18), .7, .84); calm_arm(c, 'L', (.3, -.86, .3), .95, .72, .8); c['hwR'] = np.tile(wristQ(4., -24., -18., 'R'), (len(c['hip']), 1)); c['hwL'] = np.tile(wristQ(8., 4., -4., 'L'), (len(c['hip']), 1)); return loopclip('Run_Fwd', c, v)

def turned(side, hip=52., chest=14., foot=58.):
    """orientation warping: the run travels sideways, pelvis and feet turn most of the way, the trunk winds back to the front"""
    c, v = run(name='09_01', a=.05, b=.78, F=20); level(c, 4); q = ypr(90.); hq = c['hipQ']; e = to_ypr(hq); c['hipQ'] = qalign(ypr(hip + e[:, 0] * .8, e[:, 1] * .7, e[:, 2] * .8 - 3)); ce = to_ypr(qmul(hq, c['chQ'])); chq = ypr(chest + ce[:, 0] * .6, ce[:, 1] * .8 + 1, ce[:, 2] * .7 - 2); c['chQ'] = qalign(qmul(qinv(c['hipQ']), chq)); c['hdQ'] = qalign(qmul(ypr(0 * e[:, 0] + 1), c['hdQ']))
    for k in WORLDV:
        if k in c: c[k] = rot(q, c[k])
    for s in 'LR':
        fe = to_ypr(c['fq' + s]); w = smooth((np.cos(np.radians(fe[:, 1])) - .2) / .5); c['fq' + s] = qalign(qmul(np.broadcast_to(ypr(foot), c['fq' + s].shape), c['fq' + s])); c['kn' + s] = nrm(rot(ypr(foot - 4), c['kn' + s])); c['fp' + s] = c['fp' + s] + rot(ypr(hip), np.array([SG[s] * .035, 0, 0]))
    v = rot(q, v)
    if side == 'R': c = mirror(c); v = v * [-1, 1, 1]
    return c, v
def armed(c, loft=0.): # the ready carriage of the arms on top of a gait
    hands(c, 'grip', 'loose'); calm_arm(c, 'R', (.34, -.86, .3), .5, .8); calm_arm(c, 'L', (.3, -.74, .5), .55, .7, .8); n = len(c['hip']); c['hwR'] = np.tile(wristQ(4., -20., -14., 'R'), (n, 1)); c['hwL'] = np.tile(wristQ(8., 4., -4., 'L'), (n, 1)); return c
@clip
def Strafe_L(): c, v = turned('L'); armed(c); return loopclip('Strafe_L', c, v)
@clip
def Strafe_R(): c, v = turned('R'); armed(c); return loopclip('Strafe_R', c, v)
def stretch(c, k): # longer or shorter strides
    for n in WORLDV:
        if n in c: c[n] = c[n] * [1, 1, k]
    return c
@clip
def Walk_Back(): # short quick steps, toe first
    c, d = cycle('143_39', 1.96, 2.58, 20); v = np.array([0, 0, d])
    if np.cos(np.radians(heading(c))) < 0: turn(c, 180); v = -v
    c = sym(c, v); stretch(c, 1.16); v = v * 1.16; level(c, 5); armed(c); c['hip'][:, 1] -= .035
    for s in 'LR': c['fp' + s] += [SG[s] * .045, 0, 0]; c['fq' + s] = qalign(qmul(np.broadcast_to(ypr(SG[s] * 8), c['fq' + s].shape), c['fq' + s]))
    return loopclip('Walk_Back', c, v, slow=1.1, lift=.06)
