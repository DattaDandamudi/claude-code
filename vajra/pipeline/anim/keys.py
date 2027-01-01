"""Key poses -> channels. Each key gives only what changes; the rest carries over from the key before it.
  hip (x, y, z)   offset of the hips from standing: + left, up, forward          hr ch hd (yaw, pitch, roll)  hips, chest, head in character space (yaw + left, pitch + forward, roll + right)
  R L             wrist target. ('w', x, y, z) character space, or ('c', out, up, fwd) from the own shoulder in the chest's frame, metres
  Re Le           elbow direction (out, up, fwd), chest frame                     Rc Lc (lift, reach) extra clavicle, degrees
  Rh Lh           direction of a haft held in the fist, character space; 'c' first: chest frame. The wrist is solved inside its limits
  Rp Lp           ((fingers), (palm normal)) open hand, character space           Rw Lw (flex, deviation, pronation) degrees relative to the forearm
  Rf Lf           hand shape from hands.py / mocap.HANDS
Feet are tracks of their own: plant, step, heel. y is ground height. travel(t): how far the root has moved; everything is authored in the world and the travel is taken out afterwards, so planted feet stay planted when the game moves the body by the same amount."""
from rig import *
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import gaussian_filter1d
from hands import HANDS
BODY = ('hip', 'hipQ', 'chQ', 'hdQ'); ARM = ('ad', 'ar', 'ae', 'cl', 'hw', 'fg')
SHO = {s: B[s]['p']['upper_arm'] for s in 'LR'}
WARN = []
def V(v, s=None): v = np.asarray(v, float); return v * [SG[s], 1, 1] if s else v
def warp_lim(hw, s, what, flex=(-62, 68), dev=(-38, 24), pron=(-88, 88)):
    f, d, p = np.moveaxis(wrist({'hw' + s: hw}, s), -1, 0); f2, d2, p2 = np.clip(f, *flex), np.clip(d, *dev), np.clip(p, *pron); e = np.abs(np.stack([f - f2, d - d2, p - p2], -1)).max()
    if e > 4: WARN.append(f'{what} {s}: wrist flex {f.min():.0f}..{f.max():.0f} dev {d.min():.0f}..{d.max():.0f} pron {p.min():.0f}..{p.max():.0f}')
    return wristQ(f2, d2, p2, s) if e > .5 else hw
DEF = dict(hip=(0, -.02, 0), hr=(0, 0, 0), ch=(0, 2, 0), hd=(0, 0, 0), R=('c', .09, -.5, .05), L=('c', .09, -.5, .05), Re=(.25, -.5, -.8), Le=(.25, -.5, -.8), Rc=(0, 0), Lc=(0, 0), Rw=(5, 5, -10), Lw=(5, 5, -10), Rf='relax', Lf='relax')
def one(c): return {k: np.asarray(v, float)[None] for k, v in c.items()}
def wrist_solve(sh, W, b, s, pole, goal, prev):
    """elbow swivel, forearm roll and wrist that point a haft (or an open hand) where the key wants it, as comfortably as an arm allows"""
    l1, l2 = np.linalg.norm(b['ua']), np.linalg.norm(b['fa']); u = nrm(W - sh); pole = nrm(pole - u * (pole @ u)); c0 = [0, -10, -5, 0]; c0 = [prev[0], np.clip(prev[1], -70, 70), -5, 0] if prev else c0; fd = nrm(b['fa'])
    lo, hi = np.array([-75, -86, -37, -38.]), np.array([75, 86, 23, 48.]); best = None
    for lev, (span, n) in enumerate((((75, 86, 30, 42), (11, 15, 7, 5)), ((15, 12, 9, 20), (5, 5, 5, 5)), ((6, 5, 4, 8), (5, 5, 5, 5)))):
        ce = np.array([0, 0, -7, 5.]) if lev == 0 else best; ax = [np.clip(np.linspace(ce[k] - span[k], ce[k] + span[k], n[k]), lo[k], hi[k]) for k in range(4)]; pl = rot(axq(u, ax[0]), pole); E, W2, v = two_bone(np.broadcast_to(sh, pl.shape), l1, l2, np.broadcast_to(W, pl.shape), pl); f0 = m2q(m2(frame(W2 - E, -v), HA[s][1].T))
        P_, D_, F_ = np.meshgrid(ax[1], ax[2], ax[3], indexing='ij'); q = qmul(f0[:, None, None, None], wristQ(F_, D_, P_, s)[None]); hz = rot(q, Z); ang = lambda a, g: np.degrees(np.arccos(np.clip(a @ g, -1, 1)))
        e = ang(hz, goal[0]) if goal[1] is None else np.maximum(ang(rot(q, fd), goal[0]), ang(rot(q, -Y), goal[1])); ph = ax[0][:, None, None, None]
        cost = (e / 9) ** 2 + .7 * (P_ / 75) ** 2 + .3 * ((D_ + 5) / 30) ** 2 + .7 * (F_ / 30) ** 2 + 1.1 * (ph / 50) ** 2
        if prev: cost = cost + .9 * ((P_ - prev[1]) / 75) ** 2
        k = np.unravel_index(np.argmin(cost), cost.shape); best = np.array([ax[0][k[0]], ax[1][k[1]], ax[2][k[2]], ax[3][k[3]]]); err = e[k]; qb = pl[k[0]]
    return (best[0], best[1]), wristQ(best[3], best[2], best[1], s), qb, float(err)
def pose(d, name='', prev=None):
    """one key dictionary (complete) -> channel values"""
    c = {}; c['hip'] = HIP0 + V(d['hip']); hQ = ypr(*d['hr']); cQ = ypr(*d['ch']); c['hipQ'] = hQ; c['chQ'] = qmul(qinv(hQ), cQ); c['hdQ'] = ypr(*d['hd'])
    q1, q2 = qmul(hQ, qpow(c['chQ'], .3)), qmul(hQ, qpow(c['chQ'], .65)); p = c['hip']
    for q, a, b in ((hQ, 'DEF-hips', 'DEF-spine.001'), (q1, 'DEF-spine.001', 'DEF-spine.002'), (q2, 'DEF-spine.002', 'DEF-spine.003')): p = p + rot(q, S.P[J[b]] - S.P[J[a]])
    for s in 'LR':
        N = {'R': 'R', 'L': 'L'}[s]; b = B[s]; t = d[N]; sw = b['sw']
        w = V(t[1:], s) if t[0] == 'c' else rot(qinv(cQ), V(t[1:]) - p) - sw
        r = np.linalg.norm(w); c['ad' + s] = w / r; c['ar' + s] = np.array([min(r / b['la'], 1.06)]); c['ae' + s] = nrm(V(d[N + 'e'], s)); c['cl' + s] = np.array(d[N + 'c'], float); ad = w / r; cl = qmul(cQ, clavQ(auto_clav(ad, s) + c['cl' + s], s)); sh = p + rot(cQ, b['p']['shoulder'] - S.P[CH]) + rot(cl, b['clav'])
        W = p + rot(cQ, sw + ad * c['ar' + s] * b['la']); pole = rot(cQ, c['ae' + s]); pv = (prev or {}).get(s)
        if d.get(N + 'h') is not None: h = d[N + 'h']; h = rot(cQ, V(h[1:], s)) if h[0] == 'c' else V(h); goal = (nrm(h), None)
        elif d.get(N + 'p') is not None: goal = tuple(nrm(V(x)) for x in d[N + 'p'])
        else: goal = None
        if goal is None: hw = wristQ(*d[N + 'w'], s); sol = (0., d[N + 'w'][2])
        else:
            sol, hw, pole, err = wrist_solve(sh, W, b, s, pole, goal, pv); c['ae' + s] = rot(qinv(cQ), pole)
            if err > 16: WARN.append(f'{name} {s}: hand misses its direction by {err:.0f} deg')
        if prev is not None: prev[s] = sol
        c['hw' + s] = hw; c['fg' + s] = np.array(HANDS[d[N + 'f']][s], float)
    return c
GROUP = dict(hip=('hip', 'hipQ'), ch=('chQ',), hd=('hdQ',), R=('adR', 'arR', 'aeR', 'clR'), Rh=('hwR', 'fgR'), L=('adL', 'arL', 'aeL', 'clL'), Lh=('hwL', 'fgL'))
LAG = dict(hip=-.01, ch=.0, hd=-.02, R=.015, Rh=.03, L=.02, Lh=.045)
def interp(t, v, T, loop=0., quat=False, lin=False):
    t = np.array(t, float); v = np.array(v, float)
    if quat: v = qalign(v)
    if len(t) == 1: return np.repeat(v, len(T), 0)
    if loop:
        vv = v
        if quat: a = v[-1] * (1 if v[-1] @ v[0] >= 0 else -1); b = v[0] * (1 if v[-1] @ v[0] >= 0 else -1); vv = np.concatenate([v[:-1] * (1 if v[-1] @ v[0] >= 0 else -1), v, v[1:] * (1 if v[-1] @ v[0] >= 0 else -1)])
        else: vv = np.concatenate([v[:-1], v, v[1:]])
        t = np.concatenate([t[:-1] - loop, t, t[1:] + loop]); v = vv
    if lin: i = np.clip(np.searchsorted(t, T, 'right') - 1, 0, len(t) - 2); u = np.clip((T - t[i]) / np.maximum(t[i + 1] - t[i], 1e-9), 0, 1)[:, None]; return v[i] * (1 - u) + v[i + 1] * u
    return PchipInterpolator(t, v, axis=0, extrapolate=False)(np.clip(T, t[0], t[-1]))
class Act:
    def __init__(s, name, dur, loop=False, lag=None, base=None, travel=None, servo=None):
        s.servo = servo
        s.name, s.dur, s.loop = name, dur, loop; s.F = int(round(dur * FPS)) + 1; s.T = np.arange(s.F) / FPS; s.keys = []; s.cur = dict(DEF); s.lag = {**LAG, **(lag or {})}; s.feet = {'L': [], 'R': []}; s.post = []; s.base = base; s.travel = travel; s.ev = {}; s.prev = {}; s.kn = {'L': None, 'R': None}
    def k(s, t, **d):
        for N in 'RL': # a new way of giving the hand replaces the old one
            for a in 'hpw':
                if N + a in d:
                    for b in 'hpw':
                        if b != a: s.cur.pop(N + b, None)
        s.cur.update(d); s.keys.append((t, pose(s.cur, f'{s.name}@{t:.2f}', s.prev))); return s
    def again(s, t, t0=0.): # repeat an earlier key, for loops
        for a, p in s.keys:
            if abs(a - t0) < 1e-6: s.keys.append((t, p)); return s
    # ---- feet: (x, z, yaw) in metres and degrees, x is the real coordinate (+ left)
    def plant(s, L=None, R=None, t=0.):
        for n, v in (('L', L), ('R', R)):
            if v is not None: s.feet[n].append((t, dict(x=v[0], z=v[1], yaw=v[2] if len(v) > 2 else 0, y=v[3] if len(v) > 3 else 0, heel=v[4] if len(v) > 4 else 0, bank=0, toe=None)))
        return s
    def foot(s, n, t, **d): a = dict(s.feet[n][-1][1]) if s.feet[n] else dict(x=0, z=0, yaw=0, y=0, heel=0, bank=0, toe=None); a.update(d); s.feet[n].append((t, a)); return s
    def step(s, n, t0, t1, to, h=.07, peel=28, strike=-9, yaw=None): # heel peels, toe leaves, arc, heel lands, sole slaps down
        a = dict(s.feet[n][-1][1]); d = t1 - t0; x, z = to[:2]; y = to[2] if len(to) > 2 else a['yaw']; gy = to[3] if len(to) > 3 else a['y']; A = lambda u, **q: s.foot(n, t0 + d * u, x=a['x'] + (x - a['x']) * q.pop('m'), z=a['z'] + (z - a['z']) * (q.pop('mz', None) or 0), **q)
        m = lambda u: u * u * (3 - 2 * u); s.feet[n].append((t0, a)); g0 = a['y']
        for u, mm, hh, hl in ((.18, .03, .12, peel * .8), (.42, .36, .85, peel), (.66, .74, 1., peel * .35), (.88, .975, .28, strike), (1., 1., 0, 0 if abs(strike) < 5 else strike * .25)): s.foot(n, t0 + d * u, x=a['x'] + (x - a['x']) * mm, z=a['z'] + (z - a['z']) * mm, yaw=a['yaw'] + (y - a['yaw']) * m(u), y=g0 + (gy - g0) * m(u) + h * hh, heel=hl, bank=0, toe=None)
        if abs(strike) >= 5: s.foot(n, min(t1 + .05, s.dur), heel=0)
        return s
    def knees(s, L=None, R=None): s.kn.update({k: v for k, v in (('L', L), ('R', R)) if v is not None}); return s
    def then(s, f): s.post.append(f); return s
    def _foot(s, n):
        K = s.feet[n]; seen = {}; 
        for t, d in K: seen[round(t, 4)] = d
        t = sorted(seen); ch = {}
        for k in ('x', 'z', 'yaw', 'y', 'heel', 'bank'): ch[k] = interp(t, [[seen[q][k]] for q in t], s.T, s.dur if s.loop else 0, lin=bool(s.servo))[:, 0]
        b = B[n]; th = b['toe0'][1]; hl = b['heel'] - b['toe0']; q = qmul(ypr(ch['yaw']), qmul(axq(Z, ch['bank']), axq(X, ch['heel']))); p = np.stack([ch['x'], ch['y'], ch['z']], -1); hz = np.where(ch['heel'][:, None] < 0, rot(ypr(ch['yaw']), np.broadcast_to(hl, p.shape)) - rot(q, np.broadcast_to(hl, p.shape)), 0); p = p + hz
        toe = np.array([[(seen[q_]['toe'] if seen[q_]['toe'] is not None else max(0, min(72, seen[q_]['heel'])))] for q_ in t], float); return p, q, interp(t, toe, s.T, s.dur if s.loop else 0)
    def build(s):
        c = {} if s.base is None else copy(s.base); inv = {k: g for g, ks in GROUP.items() for k in ks}
        if s.keys:
            s.keys.sort(key=lambda a: a[0]); t = np.array([k[0] for k in s.keys]); ts = t / max(t[-1], 1e-9)
            for k in s.keys[0][1]:
                lg = s.lag.get(inv[k], 0); w = np.minimum(1, np.minimum(t, t[-1] - t) / .08) if not s.loop else 1.; tt = t + lg * w; v = [p[k] for _, p in s.keys]
                if k.startswith('fg'): a = interp(tt, v, s.T, s.dur if s.loop else 0); a = nrm(a.reshape(len(a), -1, 4)).reshape(len(a), -1)
                else:
                    T = s.T
                    if s.loop and lg: T = (s.T - lg) % s.dur; tt = t
                    a = interp(tt, v, T, s.dur if s.loop else 0, quat=k in QK, lin=bool(s.servo))
                    if s.servo: a = spring(a, *s.servo, loop=s.loop)
                    if k in QK or k[:2] in ('ad', 'ae'): a = nrm(a)
                c[k] = a
        for n in 'LR':
            if s.feet[n]: c['fp' + n], c['fq' + n], c['ft' + n] = s._foot(n)
        for n in 'LR':
            if s.feet[n] or 'kn' + n not in c: c['kn' + n] = kneepole(c, n, s.kn[n])
        for f in s.post:
            r = f(c, s.T); c = r if r is not None else c
        if s.travel is not None:
            tr = np.zeros((s.F, 3)); v = np.asarray(s.travel(s.T)); tr[:] = v if v.ndim == 2 and v.shape[1] == 3 else np.stack([v[:, 0], 0 * v[:, 0], v[:, 1]], -1) if v.ndim == 2 else np.stack([0 * v, 0 * v, v], -1); s.tr = tr
            for k in ('hip', 'fpL', 'fpR'): c[k] = c[k] - tr
        else: s.tr = np.zeros((s.F, 3))
        s.c = c; return c
def kneepole(c, s, k=None): # knees follow the foot, tempered by the pelvis, a little outward. k: (extra yaw outward, weight of the foot)
    out, w = k if k is not None else (8, .6); fy = np.radians(to_ypr(ypr(0) if False else c['fq' + s])[:, 0]); f = rot(c['fq' + s], np.array([0, 0, 1.])); g = rot(c['hipQ'], np.array([0, 0, 1.])); f = f + rot(c['fq' + s], np.array([0, 1., 0])) * -np.sign(f[:, 1:2]) * smooth((np.abs(f[:, 1:2]) - .5) / .4) * 1.5; v = nrm(f * [1, 0, 1] + [0, 0, 1e-6]) * w + nrm(g * [1, .0, 1] + [0, 0, 1e-6]) * (1 - w); v = nrm(rot(axq(Y, np.asarray(out) * SG[s] * np.ones(len(v))), v) + [0, .12, 0]); u = smooth((np.abs(g[:, 1:2]) - .55) / .3); return nrm(v * (1 - u) + nrm(g + rot(c['hipQ'], np.array([.25 * SG[s], 0, 0]))) * u)
# ---------------------------------------------------------------- secondary motion and layers
def ease(t, a, b): return smooth((np.asarray(t, float) - a) / (b - a))
def bump(t, a, p, b): return ease(t, a, p) * (1 - ease(t, p, b))
def angvel(q): # body-frame angular velocity, rad/s, centred
    w = qlog(qmul(qinv(q[:-1]), q[1:])) * FPS; return np.concatenate([w[:1], (w[1:] + w[:-1]) / 2, w[-1:]])
def drag(c, s, tau=.03, lim=22, sigma=.8, loop=False):
    """the hand trails the forearm while it accelerates and runs past it when it stops"""
    D, P, i = solve(c, False); w = angvel(qalign(i['f0' + s])); w = gaussian_filter1d(w, sigma, axis=0, mode='wrap' if loop else 'nearest'); ax = nrm(B[s]['fa']); w = w - ax * np.sum(w * ax, -1, keepdims=True) * .7; v = -w * tau; m = np.linalg.norm(v, axis=-1, keepdims=True); L_ = np.radians(lim); v = v * np.where(m > 1e-6, L_ * np.tanh(m / L_) / np.maximum(m, 1e-6), 1); c['hw' + s] = warp_lim(qmul(qexp(v), nrm(c['hw' + s])), s, 'drag'); return c
def noise(T, seed, f=1.2, dur=None, n=1): # smooth, periodic when dur is given
    r = np.random.default_rng(seed); out = np.zeros((len(T), n)); base = dur or max(T[-1], 1e-3); K = max(1, int(round(f * base * 1.6)))
    for k in range(1, K + 1): a = r.normal(size=(2, n)) / np.sqrt(K) * np.exp(-.5 * (k / max(f * base, 1e-3)) ** 2); out += np.cos(2 * np.pi * k * T / base)[:, None] * a[0] + np.sin(2 * np.pi * k * T / base)[:, None] * a[1]
    return out
def spring(x, f=3., z=.45, loop=False): # second order follower, for overlap
    x = np.asarray(x, float); w = 2 * np.pi * f; h = 1 / FPS / 8; n = len(x); y = x[0].copy(); v = np.zeros_like(y); out = np.empty_like(x)
    for rep in range(3 if loop else 1):
        for i in range(n):
            a, b = x[max(i - 1, 0)] if i or not loop else x[-2], x[i]
            for j in range(8): u = (j + 1) / 8; tg = a + (b - a) * u; v = v + h * (w * w * (tg - y) - 2 * z * w * v); y = y + h * v
            out[i] = y
    return out
def addrot(c, k, yaw=0, pitch=0, roll=0, pre=False): q = ypr(np.asarray(yaw, float) * np.ones(len(c[k])), np.asarray(pitch, float) * np.ones(len(c[k])), np.asarray(roll, float) * np.ones(len(c[k]))); c[k] = qmul(q, c[k]) if pre else qmul(c[k], q); return c
def mix(a, b, w, only=None): # blend channel sets, w (F,) 0..1
    o = {}; w = np.asarray(w, float).reshape(-1, 1) * np.ones((len(a['hip']), 1))
    for k in a:
        if k not in b or (only and not any(k.startswith(x) for x in only)): o[k] = a[k]; continue
        x, y = a[k], b[k]
        if k in QK: o[k] = slerp(nrm(x), nrm(y), w[:, 0])
        elif k.startswith('fg'): X_, Y_ = x.reshape(len(x), -1, 4), y.reshape(len(y), -1, 4); sg = np.sign(np.sum(X_ * Y_, -1, keepdims=True) + 1e-9); o[k] = nrm(X_ * (1 - w[..., None]) + Y_ * sg * w[..., None]).reshape(len(x), -1)
        else: v = x * (1 - w) + y * w; o[k] = nrm(v) if k[:2] in ('ad', 'ae', 'kn') else v
    return o

# ---------------------------------------------------------------- characters that do not move like people
def holds(t, seed, gap=.35, dur=None, n=1, snap=.05): # random positions that are held and let go all at once; periodic when dur is given
    r = np.random.default_rng(seed); T = dur or t[-1]; k = max(2, int(round(T / gap))); at = np.sort((np.arange(k) + r.uniform(-.32, .32, k)) * T / k) ; val = r.normal(size=(k, n)) * .8; out = np.empty((len(t), n))
    for i, x in enumerate(t):
        x = x % T if dur else x; j = np.searchsorted(at, x, 'right') - 1; a = val[j - 1] if (j > 0 or dur) else val[0]; b = val[j]; s0 = at[j] if j >= 0 else at[-1] - T; u = np.clip((x - s0) / snap, 0, 1); ring = np.exp(-(x - s0) * 16) * np.sin((x - s0) * 55) * .35 if x >= s0 else 0; out[i] = a + (b - a) * u + (b - a) * ring
    return out
def jerk(c, t, seed, k=1., dur=None, w=None, left=True): # dry joints: head, ribs, shoulders and the idle hand tick
    w = np.ones(len(t)) if w is None else np.asarray(w, float); w = (w * k)[:, None]; h = holds(t, seed, .42, dur, 3) * w; b = holds(t, seed + 1, .6, dur, 3) * w; l = holds(t, seed + 2, .33, dur, 4) * w; c['hdQ'] = qmul(c['hdQ'], ypr(h[:, 0] * 7, h[:, 1] * 4, h[:, 2] * 9)); c['chQ'] = qmul(c['chQ'], ypr(b[:, 0] * 3.2, b[:, 1] * 1.8, b[:, 2] * 2.6)); c['clL'] = c['clL'] + np.stack([l[:, 0] * 5, l[:, 1] * 3], -1); c['clR'] = c['clR'] + np.stack([b[:, 1] * 4, b[:, 2] * 3], -1)
    if left: c['hwL'] = qmul(c['hwL'], qexp(np.radians(np.stack([0 * l[:, 0], l[:, 2] * 8, l[:, 3] * 14], -1))))
    return c
def two_hand(c, off=-.3, w=None, pole=None):
    """the left hand on the same haft, off metres from the right one. One roll angle for the whole clip, the one the wrist likes best"""
    D, P, _ = solve(c, False); F = len(P); hR, hL = jn('hand', 'R'), jn('hand', 'L'); g = P[:, hR] + rot(qmul(D[:, hR], S.Q[hR]), np.array([0, .085, .01])); ax = rot(D[:, hR], Z); cQ = D[:, CH]; b = B['L']; C = P[:, CH] + rot(cQ, b['sw']); G = g + ax * off; side = rot(cQ, X); best = None; ref = frame(ax, side)
    for a in range(0, 360, 10):
        y = ref[..., 1] * np.cos(np.radians(a)) + ref[..., 2] * np.sin(np.radians(a)); R = np.stack([np.cross(y, ax), y, ax], -1); HQ = m2q(R) # the hand's fingers point along y... its bone +Y axis
        loc = S.Q[hL]; Dh = qmul(HQ, np.broadcast_to(qinv(nrm(HAF)), HQ.shape)); W = G - rot(qmul(Dh, np.broadcast_to(loc, Dh.shape)), np.array([0, .085, .01])); v = W - C; r = np.linalg.norm(v, axis=-1, keepdims=True); d = {k: c[k].copy() for k in c}; d['adL'] = rot(qinv(cQ), v / r); d['arL'] = np.minimum(r / b['la'], 1.06); d['aeL'] = np.repeat(nrm(np.array(pole or (.7, -.5, -.3), float))[None], F, 0); D2, P2, i2 = solve(d, False); d['hwL'] = qalign(qmul(qinv(i2['f0L']), Dh)); ww = np.ones(F) if w is None else w; wr = wrist(d, 'L'); cost = (ww[:, None] * (np.maximum(0, np.abs(wr - [3, -7, 0]) - [62, 30, 86]) ** 2 + .01 * wr ** 2)).mean() + 4e3 * (ww[:, None] * np.maximum(0, r / b['la'] - 1)).mean()
        if best is None or cost < best[0]: best = (cost, d, wr, a)
    _, d, wr, a = best; ww = np.ones(F) if w is None else np.asarray(w); d['hwL'] = warp_lim(d['hwL'], 'L', 'two-hand'); d['fgL'] = np.tile(HANDS['grip']['L'], (F, 1)); return mix(c, d, ww, only=('adL', 'arL', 'aeL', 'hwL', 'fgL', 'clL'))
HAF = m2q(np.stack([np.cross(nrm(B['L']['fa']), Z), nrm(B['L']['fa']), Z], -1)) # the left hand's own frame: fingers, thumb side

def circle(H, K, A, y, out): # the joint K between H and A, turned about H-A until it clears y; never above the line. out: world direction it should open towards
    u = nrm(A - H); C = H + u * np.sum((K - H) * u, -1, keepdims=True); h = np.linalg.norm(K - C, axis=-1); e1 = nrm(Y - u * u[:, 1:2]); e2 = np.cross(u, e1); v = nrm(K - C); sg = np.where(np.sum(e2 * (v + .12 * out), -1) > 0, 1., -1.) # its own side, so that nothing flips
    k = np.clip((y - C[:, 1]) / np.maximum(h * np.maximum(e1[:, 1], .05), 1e-4), -1, .15); return np.where(((K[:, 1] < y) & (h > .03))[:, None], e1 * k[:, None] + e2 * (sg * np.sqrt(1 - k * k))[:, None], v)
def grounded(c, loop=False, feet=True):
    """nothing passes through the ground: the trunk is lifted, hands and feet rest on it, knees and elbows open sideways. Measured on the skinned body"""
    import view; dom = view.M['j'][np.arange(len(view.M['j'])), view.M['w'].argmax(1)]; nm = np.array([S.names[j].replace('DEF-', '') for j in dom]); side = np.array([n.split('.')[-1] if n[-2:] in ('.L', '.R') else '' for n in nm]); base = np.array([n.split('.')[0] for n in nm]); trunk = np.isin(base, ('hips', 'spine', 'neck', 'head', 'shoulder')); limb = np.isin(base, ('hand', 'f_index', 'f_middle', 'f_ring', 'f_pinky', 'thumb')); ft = np.isin(base, ('foot', 'toe')); F = len(c['hip'])
    D, P, i = solve(c); H0 = {s: D[:, jn('hand', s)].copy() for s in 'LR'}; A0 = {s: np.concatenate([c['ad' + s] * np.asarray(c['ar' + s]).reshape(F, 1), c['ae' + s]], 1) for s in 'LR'}; chk = np.min([P[:, jn('hips')][:, 1] - .1, P[:, jn('head')][:, 1] - .1] + [P[:, jn(n, s)][:, 1] for s in 'LR' for n in ('hand', 'forearm', 'shin')], 0); act = np.where(chk < .19)[0]
    if not len(act): return c
    from scipy.ndimage import maximum_filter1d
    def soften(x):
        if x.max() < .004: return x * 0
        m = 'wrap' if loop else 'nearest'; y = x[:-1] if loop else x; y = gaussian_filter1d(maximum_filter1d(y, 3, mode=m), 1.1, mode=m); return np.append(y, y[0]) if loop else y
    def low(D, P, masks): r = np.zeros((len(masks), F)); [r.__setitem__((slice(None), f), [max(0., -v[m].min()) for v in (view.skin(D[f], P[f])[0][:, 1],) for m in masks]) for f in act]; return r
    for it in range(3):
        D, P, i = solve(c); r = low(D, P, [trunk] + [limb & (side == s) for s in 'LR'] + [ft & (side == s) for s in 'LR']); up = soften(r[0]); c['hip'] = c['hip'] + up[:, None] * [0, 1, 0]
        for q, s in enumerate('LR'):
            if feet and it: c['fp' + s] = c['fp' + s] + soften(r[3 + q])[:, None] * [0, 1, 0]
            x = soften(r[1 + q] - (up if it == 0 else 0) * 0)
            if x.max() > 0: b = B[s]; W = P[:, jn('hand', s)] + (x + up)[:, None] * [0, 1, 0]; C = P[:, CH] + up[:, None] * [0, 1, 0]; d = (rot(qinv(D[:, CH]), W - C) - b['sw']) / b['la']; L_ = np.linalg.norm(d, axis=-1, keepdims=True); m = (x > 1e-4)[:, None]; c['ad' + s] = np.where(m, d / L_, c['ad' + s]); c['ar' + s] = np.where(m, L_.reshape(c['ar' + s].shape) if c['ar' + s].ndim > 1 else L_, c['ar' + s])
    D, P, i = solve(c)
    for s in 'LR':
        o = rot(c['hipQ'], np.array([SG[s], 0, 0])); g = lambda n: P[:, jn(n, s)]
        if g('shin')[:, 1].min() < .06: c['kn' + s] = circle(g('thigh'), g('shin'), g('foot'), .06, o)
        if g('forearm')[:, 1].min() < .055: c['ae' + s] = rot(qinv(D[:, CH]), circle(g('upper_arm'), g('forearm'), g('hand'), .055, rot(D[:, CH], np.array([SG[s], 0, 0]))))
    D, P, i = solve(c)
    for s in 'LR': # the hand keeps the way it was pointing, as far as the wrist allows
        m = np.abs(np.concatenate([c['ad' + s] * np.asarray(c['ar' + s]).reshape(F, 1), c['ae' + s]], 1) - A0[s]).max(1) > 1e-3
        if m.any(): c['hw' + s] = qalign(np.where(m[:, None], warp_lim(qmul(qinv(i['f0' + s]), H0[s]), s, 'ground'), nrm(c['hw' + s])))
    return c
