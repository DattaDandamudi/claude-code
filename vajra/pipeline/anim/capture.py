"""Motion capture as clips: a stretch of a take, turned to face +Z, its time bent, its cycle closed, its soles locked to the ground."""
from mocap import *
from keys import *
def sample_at(c, x): # channels at fractional frames x
    n = len(c['hip']); x = np.clip(np.asarray(x, float), 0, n - 1); i = np.minimum(x.astype(int), n - 2); u = x - i; o = {}
    for k, v in c.items():
        if k == 'k' or k.startswith('_low'): continue
        o[k] = slerp(v[i], v[i + 1], u) if k in QK else v[i] * (1 - u[:, None]) + v[i + 1] * u[:, None]
        if k in QK: o[k] = qalign(o[k])
        elif k[:2] in ('ad', 'ae', 'kn'): o[k] = nrm(o[k])
    return o
WORLDV = ('hip', 'fpL', 'fpR', '_ankL', '_ankR'); WORLDD = ('knL', 'knR'); WORLDQ = ('hipQ', 'hdQ', 'fqL', 'fqR')
def turn(c, yaw): # rotate the whole performance about Y, degrees
    q = ypr(yaw)
    for k in WORLDV + WORLDD:
        if k in c: c[k] = rot(q, c[k])
    for k in WORLDQ: c[k] = qmul(np.broadcast_to(q, c[k].shape), c[k])
    return c
def shift(c, d):
    for k in WORLDV:
        if k in c: c[k] = c[k] + np.asarray(d, float)
    return c
def heading(c, i=slice(None)): f = nrm(np.mean(rot(c['hipQ'][i], Z), 0) * [1, 0, 1]); return np.degrees(np.arctan2(f[0], f[2]))
def dist(c, a, b): # how different two instants are, positions of hands, feet and the lean of the trunk
    o = 0
    for k in ('fpL', 'fpR'): o += np.sum(((c[k][a] - c['hip'][a]) - (c[k][b] - c['hip'][b])) ** 2)
    for k in ('adL', 'adR'): o += .25 * np.sum((c[k][a] - c[k][b]) ** 2)
    return np.sqrt(o + .2 * np.sum((rot(c['hipQ'][a], Y) - rot(c['hipQ'][b], Y)) ** 2) + np.sum((c['hip'][a, 1] - c['hip'][b, 1]) ** 2))
def best_cycle(name, a, b, tmin, tmax, step=3, vmin=0.): # the stretch of a take that repeats best, seconds
    c = clean(load(name, a, b, 120)); n = len(c['hip']); best = (9, 0, 0)
    for i in range(0, n, step):
        for j in range(i + int(tmin * 120), min(n, i + int(tmax * 120)), 2):
            if vmin and np.linalg.norm((c['hip'][j] - c['hip'][i])[[0, 2]]) < vmin * (j - i) / 120: continue
            d = dist(c, i, j)
            if d < best[0]: best = (d, a + i / 120, a + j / 120)
    return best
def cycle(name, a, b, F, lock=True, ydrop=0.):
    """one cycle from a to b as F+1 frames, exactly periodic, heading +Z; returns channels (travel still in) and metres per cycle (x, z)"""
    c = load(name, max(0, a - .2), b + .2, 120); o = max(0, a - .2); d0 = clean(c); x = (np.linspace(a, b, F + 1) - o) * 120; c = sample_at(d0, x); v = c['hip'][-1] - c['hip'][0]; yaw = np.degrees(np.arctan2(v[0], v[2])); turn(c, -yaw); shift(c, -c['hip'][0] * [1, 0, 1]); v = c['hip'][-1] - c['hip'][0]; return close(c, v * [0, 0, 1]), v[2]
def close(c, v): # spread the mismatch between the ends over the cycle; v is the travel that is meant
    F = len(c['hip']) - 1; u = np.arange(F + 1)[:, None] / F - .5; o = {}
    for k, a in c.items():
        if k.startswith('_'): continue
        if k in QK: a = qalign(a); e = qmul(a[-1], qinv(a[0])); e = e * np.sign(e[3] + 1e-9); o[k] = nrm(np.stack([qmul(qpow(e, -w), q) for w, q in zip(u[:, 0], a)])); o[k][-1] = o[k][0]
        elif k.startswith('fg'): o[k] = np.repeat(a[:1], F + 1, 0)
        else:
            e = a[-1] - a[0] - (v if k in WORLDV else 0); o[k] = a - u * e
            if k[:2] in ('ad', 'ae', 'kn'): o[k] = nrm(o[k])
    return o
def phase(c, k, v): # start the loop k frames later
    F = len(c['hip']) - 1; i = (np.arange(F + 1) + k) % F; w = (np.arange(F + 1) + k) // F; o = {}
    for n, a in c.items(): o[n] = a[i] + (w[:, None] * np.asarray(v) if n in WORLDV else 0)
    return shift(o, -np.asarray(v) * (k / F))
def sym(c, v, w=.5): # average with the mirror image half a cycle later: an even gait
    m = mirror(phase(c, (len(c['hip']) - 1) // 2, v)); m = shift(m, [0, 0, 0]); return mix(c, m, np.full(len(c['hip']), w))
def contacts(c, v, lim=.03, slow=None, loop=True): # per foot, frames where it stands
    F = len(c['hip']) - 1; out = {}
    for s in 'LR':
        p = c['fp' + s]; sp = np.linalg.norm(np.gradient(np.concatenate([p[:-1] - v, p[:-1], p[:-1] + v]) if loop else p, 1 / FPS, axis=0)[:, [0, 2]], axis=-1); sp = sp[F:2 * F + 1] if loop else sp; h = p[:, 1] - p[:, 1].min(); out[s] = (h < lim) & (sp < (slow or 1.))
    return out
def plants(on, loop): # runs of True -> [(first, last)], frames may pass the end of a loop
    n = len(on) - 1 if loop else len(on); k = []; i = 0; on = on[:n]
    if loop and on.all(): return [(0, n)]
    st = next((j for j in range(n) if not on[j]), 0) if loop else 0
    while i < n:
        j = st + i
        if (on[j % n] if loop else on[j]):
            a = j
            while i < n and (on[(st + i) % n] if loop else on[st + i]): i += 1
            k.append((a, st + i - 1))
        else: i += 1
    return k
def footlock(c, v, loop=True, on=None, fade=3, lim=.03, slow=1., flat=True, y0=True, drop=2, lift=0.):
    """a planted foot does not move: the ball keeps one place, the sole lies flat, errors are paid back in the air"""
    F = len(c['hip']) - 1; on = on or contacts(c, v, lim, slow, loop); n = F if loop else F + 1; info = {}
    for s in 'LR':
        runs = [r for r in plants(on[s], loop) if r[1] - r[0] >= drop]; p = c['fp' + s]; P3 = np.concatenate([p[:n] + (k * np.asarray(v)) for k in range(-1, 4)]) if loop else p; off = np.zeros((len(P3), 3)); wt = np.zeros(len(P3)); o = n if loop else 0; segs = []
        for (a, b) in runs:
            for k in (range(-1, 3) if loop else [0]):
                A, B_ = a + o + k * n, b + o + k * n
                if A < 0 or B_ >= len(P3): continue
                m = (A + B_) / 2; i0, i1 = int(A + (B_ - A) * .2), int(B_ - (B_ - A) * .2) + 1; t = np.median(P3[i0:i1 + 1], 0); t[1] = 0 if y0 else t[1]; segs.append((A, B_, t))
        for A, B_, t in segs: off[A:B_ + 1] = t - P3[A:B_ + 1]; wt[A:B_ + 1] = 1
        known = np.nonzero(wt)[0]
        if len(known): # between plants the correction glides from one to the next
            for a, b in zip(known[:-1], known[1:]):
                if b - a > 1: u = smooth(np.arange(1, b - a) / (b - a))[:, None]; off[a + 1:b] = off[a] * (1 - u) + off[b] * u + np.array([0, lift, 0]) * np.sin(np.pi * np.arange(1, b - a) / (b - a))[:, None] ** .7
            if not loop: off[:known[0]] = off[known[0]]; off[known[-1] + 1:] = off[known[-1]]
        i = np.arange(F + 1) + o; q = P3[i] + off[i]; q[:, 1] = np.maximum(q[:, 1], 0); c['fp' + s] = q; info[s] = runs
    return info
def soles_up(c, loop=True): # no heel or toe under the ground; lift the ball, or the heel when the ball is down
    for s in 'LR':
        b = B[s]; f = rot(c['fq' + s], b['heel'] - b['toe0']); low = c['fp' + s][:, 1] + b['toe0'][1] + f[:, 1]; c['fp' + s][:, 1] += np.maximum(0, -low); ft = c['ft' + s][:, 0]
        for _ in range(4): t = rot(qmul(c['fq' + s], axq(X, -ft)), np.array([0, -b['toe0'][1], .085])); low = c['fp' + s][:, 1] + b['toe0'][1] + t[:, 1]; ft = np.minimum(70, ft + np.degrees(np.maximum(0, -low) / .075))
        c['ft' + s][:, 0] = ft; low = c['fp' + s][:, 1] + b['toe0'][1] + rot(qmul(c['fq' + s], axq(X, -ft)), np.array([0, -b['toe0'][1], .085]))[:, 1]; c['fp' + s][:, 1] += np.maximum(0, -low)
    return c
def smoothc(c, sig, loop, keys=None): # soften channels, all or some
    md = 'wrap' if loop else 'nearest'
    for k in c:
        if keys is None or any(k.startswith(x) for x in keys):
            a = qalign(c[k]) if k in QK else c[k]
            if loop: f = gaussian_filter1d(a[:-1] if not (k in QK and np.sum(a[0] * a[-1]) < 0) else a[:-1], sig, axis=0, mode='wrap'); a = np.concatenate([f, f[:1]])
            else: a = gaussian_filter1d(a, sig, axis=0, mode='nearest')
            c[k] = nrm(a) if k in QK or k[:2] in ('ad', 'ae', 'kn') else a
    return c
class Cap:
    """the same face as keys.Act, for channels that come from elsewhere"""
    def __init__(s, name, c, loop=False, travel=None, wpn='vajra', ev=None):
        s.name = name; s.F = len(c['hip']); s.T = np.arange(s.F) / FPS; s.dur = (s.F - 1) / FPS; s.loop = loop; s.ev = ev or {}; s.wpn = wpn; s.tr = np.zeros((s.F, 3)) if travel is None else travel
        for k in ('hip', 'fpL', 'fpR'): c[k] = c[k] - s.tr
        s.c = c
    def build(s): return s.c
def hands(c, R='grip', L='relax'):
    for s, h in (('R', R), ('L', L)):
        if h: c['fg' + s] = np.tile(HANDS[h][s], (len(c['hip']), 1))
    return c
