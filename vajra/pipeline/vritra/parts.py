"""Everything on the head that is not skin: lids, teeth, fangs, tongue, the dead tree, eyes and throat. Built as clean tubes and shells in the sculpted pose.
Each part: dict(name, V, F, st (along 0..1, round 0..1), W {bone: weight}, kind). Kinds: 1 lid, 2 tooth, 3 tongue, 4 wood."""
import math, numpy as np
from clay import spline, unit, rot, ss
import form as fm
from form import EYE, ER, HINGE, OPEN, RJ, jaw_pose, ry, JT, JMH, SB
T = np.linspace
GAZE = lambda s: unit((s * .955, .035, .30))                                   # where an eye looks at rest
LID = dict(margin=13., open=46., shut=-60., heavy=9.)                           # degrees above the line of sight: as sculpted, wide, closed; heavy: how far it droops at rest


def frames(P, up=(0, 1, 0)):
    P = np.asarray(P, float); t = np.gradient(P, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True); n = np.zeros_like(P); u = unit(np.asarray(up, float) - t[0] * (t[0] @ np.asarray(up, float)))
    for i in range(len(P)): u = unit(u - t[i] * (u @ t[i])); n[i] = u
    return t, n, np.cross(t, n)
def tube(P, r, seg, up=(0, 1, 0), flat=1., cap0=False, cap1=True, shape=None):
    """r: radius per point; flat: thickness over width, scalar or per point. shape(theta, i) multiplies the radius."""
    P = np.asarray(P, float); m = len(P); t, n, b = frames(P, up); r = np.broadcast_to(r, (m,)); flat = np.broadcast_to(flat, (m,)); a = T(0, 2 * math.pi, seg + 1); V = []; st = []
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]); L /= L[-1]
    for i in range(m):
        k = r[i] * (shape(a, i) if shape else 1.); V.append(P[i] + np.outer(np.sin(a) * k, b[i]) + np.outer(np.cos(a) * k * flat[i], n[i])); st.append(np.stack([np.full(seg + 1, L[i]), a / (2 * math.pi)], 1))
    V = np.concatenate(V); st = np.concatenate(st); q = np.arange(m - 1)[:, None] * (seg + 1) + np.arange(seg)[None]; q = q.ravel(); F = np.concatenate([np.stack([q, q + seg + 1, q + 1], 1), np.stack([q + 1, q + seg + 1, q + seg + 2], 1)])
    for on, i, s in ((cap0, 0, 1), (cap1, m - 1, -1)):
        if on: c = len(V); V = np.vstack([V, P[i] + t[i] * r[i] * .25 * (-s)]); st = np.vstack([st, [L[i], .5]]); k = i * (seg + 1) + np.arange(seg); F = np.vstack([F, np.stack([np.full(seg, c), k, k + 1] if s > 0 else [np.full(seg, c), k + 1, k], 1)])
    if np.einsum('i,i', V[F[:, 0], 0], np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])[:, 0]) < 0: F = F[:, ::-1]
    return V, F, st


def lids():
    out = []
    for s, nm in ((1, 'l'), (-1, 'r')):                                             # his left is +X
        c = ry(EYE, s); g = GAZE(s); ax = unit(np.cross((0, 1, 0), g)); up = np.cross(g, ax); up = up if up[1] > 0 else -up; nu, nv = 28, 18; V = []; st = []
        for j in range(nv):
            v = j / (nv - 1); psi = math.radians(LID['margin'] + 140 * v ** 1.15)
            for i in range(nu):
                u = i / (nu - 1); ph = math.radians(-86 + 172 * u); bow = .10 * math.sin(math.pi * u) * (1 - v) ** 2; p = psi + bow
                rr = ER + .050 + .060 * math.sin(math.pi * min(1, v * 1.5 + .12)) * math.cos(ph) ** .5 + .028 * math.exp(-(v / .07) ** 2) + .012 * math.sin(v * 21) * ss(.06, .2, v) * math.cos(ph) + .05 * v
                d = math.sin(ph) * ax + math.cos(ph) * (math.cos(p) * g + math.sin(p) * up); V.append(c + d * rr); st.append((v, u))
        V = np.array(V); st = np.array(st)
        rim = []; k0 = len(V)                                                         # the margin turns in to touch the eye
        for i in range(nu): u = i / (nu - 1); ph = math.radians(-86 + 172 * u); p = math.radians(LID['margin'] - 1.0) + .10 * math.sin(math.pi * u); d = math.sin(ph) * ax + math.cos(ph) * (math.cos(p) * g + math.sin(p) * up); rim.append(c + d * (ER + .008)); 
        V = np.vstack([V, rim]); st = np.vstack([st, np.stack([np.full(nu, -.06), T(0, 1, nu)], 1)]); q = (np.arange(nv - 1)[:, None] * nu + np.arange(nu - 1)[None]).ravel(); F = np.concatenate([np.stack([q, q + 1, q + nu], 1), np.stack([q + 1, q + nu + 1, q + nu], 1)]); i = np.arange(nu - 1); F = np.concatenate([F, np.stack([k0 + i, k0 + i + 1, i], 1), np.stack([k0 + i + 1, i + 1, i], 1)])
        n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); F = F[:, ::-1] if (n * (V[F[:, 0]] - c)).sum() < 0 else F
        out.append(dict(name='lid_' + nm, V=V, F=F, st=st, W={'lid_' + nm: 1.}, kind=1, axis=ax, up=up, c=c, gaze=g))
    return out
def lid_turn(P, L, deg):
    """Swing lid points about the corner-to-corner axis; positive opens."""
    up = ((rot(L['axis'], 1.) - np.eye(3)) @ L['gaze']) @ L['up'] > 0; R = rot(L['axis'], deg if up else -deg); return (np.asarray(P) - L['c']) @ R.T + L['c']


def teeth():
    out = []; g = np.random.default_rng(8)
    def one(p, d, l, r, seg, n, bend, worn, name, W, pose=None):
        d = unit(d); b = np.array((0, .02, -bend)) * l; c = [p - d * .14, p + d * l * .30 + b * .10, p + d * l * .68 + b * .48, p + d * l * .98 + b]; P = spline(c, n); m = len(P); t = T(0, 1, m); R = r * (1.06 - .10 * t) * np.sqrt(np.clip(1 - (t * (1 - .10 * worn)) ** 2.3, 0, 1)) + .006; ph = g.random() * 6.28; w2 = .05 * g.random()
        P = P if pose is None else pose(P); V, F, st = tube(P, R, seg, up=(0, 0, 1), shape=lambda a, i: 1 + .05 * np.cos(2 * a + ph) + w2 * np.cos(3 * a + ph * 2 + i * .3)); out.append(dict(name=name, V=V, F=F, st=st, W=W, kind=2, tone=g.random()))
    for s, nm in ((1, 'l'), (-1, 'r')):
        for p, d, l, r in fm.upper_teeth(): worn = g.random(); one(ry(p + (.0, 0, g.normal(0, .02)), s), ry(d, s) + g.normal(0, .05, 3), l * (1 if worn < .85 else .62), r, 8, 6, .22, worn if worn < .85 else 1.9, 'tooth', {'head': 1.})
        for p, d, l, r in fm.lower_teeth(): worn = g.random(); one(ry(p + (.0, 0, g.normal(0, .02)), s), ry(d, s) + g.normal(0, .05, 3), l * (1 if worn < .85 else .62), r, 8, 6, .22, worn if worn < .85 else 1.9, 'tooth', {'jaw': 1.}, jaw_pose)
        p, d, l, r = fm.FANG; one(ry(p, s), ry(d, s), l * (1 if s > 0 else .93), r, 16, 16, .34, .35, 'fang', {'fang_' + nm: 1.})
    return out


TONGUE = np.array([(0, -1.12, 1.75), (0, -1.00, 2.9), (0, -.88, 4.0), (0, -.82, 5.0), (0, -.74, 5.95)])       # four bones, shut pose
def tongue():
    c = spline([TONGUE[0], TONGUE[1], TONGUE[2], TONGUE[3], TONGUE[4]], 30); m = len(c); t = T(0, 1, m); w = np.interp(t, [0, .2, .6, .9, 1], [.36, .36, .28, .20, .17]); th = np.interp(t, [0, .3, 1], [.52, .46, .46]); out = []
    def W(P, z0=TONGUE[:, 2]): k = np.interp(P[:, 2], z0[:4] + .45, np.arange(4)); return k
    V, F, st = tube(c, w, 16, flat=th, cap0=True, cap1=False, shape=lambda a, i: 1 - .22 * np.exp(-(((a + math.pi) % (2 * math.pi) - math.pi) / .45) ** 2)); out.append((V, F, st * (.74, 1)))
    for s in (1, -1):
        P = spline([c[-1] + (s * .085, 0, -.10), c[-1] + (s * .13, .02, .22), c[-1] + (s * .26, .09, .62), c[-1] + (s * .46, .17, 1.02), c[-1] + (s * .56, .31, 1.38)], 16); V, F, st = tube(P, np.interp(T(0, 1, len(P)), [0, .3, 1], [.088, .070, .010]), 8, flat=.8); st = st * (.26, 1) + (.74, 0); out.append((V, F, st))
    res = []
    for V, F, st in out: k = W(V); P = jaw_pose(V); w = {f'tongue_{i + 1:02d}': np.clip(1 - np.abs(k - i), 0, 1) for i in range(4)}; root = ss(2.1, 1.6, V[:, 2]); w = {a: b * (1 - root) for a, b in w.items()}; w['jaw'] = root; res.append(dict(name='tongue', V=P, F=F, st=st, W=w, kind=3))
    return res


def tree(vol=None):
    """A pine that took root in the crown and died there: the one thing on him whose size we know."""
    g = np.random.default_rng(44); out = []; B = fm.TREE.copy()
    def limb(p, d, L, r, depth):
        n = max(4, int(L / .11)); P = [np.array(p, float)]; d = unit(d)
        for i in range(n): d = unit(d + g.normal(0, .16, 3) + np.array([-.02, .035 * (depth == 0), -.085])); P.append(P[-1] + d * L / n)
        P = np.array(P); t = T(0, 1, len(P)); R = r * ((1 - t) ** .75 * .93 + .07); flare = 1 + .9 * np.exp(-t * 9) * (depth == 0); ph = g.random() * 6; V, F, st = tube(P, R * flare, (9, 6, 5, 4)[depth], shape=lambda a, i: 1 + .13 * np.cos(3 * a + ph + i * .12) * (depth < 2)); out.append(dict(name='tree', V=V, F=F, st=st, W={'head': 1.}, kind=4))
        if depth < 3:
            for i in range((8, 4, 2)[depth]):
                u = g.uniform(.32 if depth == 0 else .25, .96); j = min(int(u * (len(P) - 1)), len(P) - 2); a = unit(P[j + 1] - P[j]); q = g.normal(size=3); q -= a * (q @ a); q = unit(q); k = L * (1 - u * .55) * g.uniform(.30, .55); limb(P[j], a * .55 + q + np.array([0, .05, -.35]), k * (1 if g.random() > .25 else .3), R[j] * .62, depth + 1)
    limb(B - (0, .14, 0), (.10, 1, .05), 2.15, .115, 0); return out


def eye_mesh(seg=40, rings=26):
    """Eyeball about the origin, looking along +Z, and the cornea over it. UV: the disc seen from the front, pupil at .5 .5."""
    def ball(prof, full=True):
        V = []; U = []
        for a, r in prof:
            for i in range(seg + 1): t = 2 * math.pi * i / seg; V.append((math.sin(a) * math.cos(t) * r, math.sin(a) * math.sin(t) * r, math.cos(a) * r)); k = .36 * a / .92 if a <= .92 else .36 + .14 * (a - .92) / (math.pi - .92); U.append((.5 + k * math.cos(t), .5 - k * math.sin(t)))
        V, U = np.array(V), np.array(U); m = len(prof); q = (np.arange(m - 1)[:, None] * (seg + 1) + np.arange(seg)[None]).ravel(); F = np.concatenate([np.stack([q, q + seg + 1, q + 1], 1), np.stack([q + 1, q + seg + 1, q + seg + 2], 1)]); return V, F, U
    iris = .92                                                                        # half angle of the iris
    a = np.concatenate([T(0, iris, 12), T(iris + .06, math.pi, rings - 12)]); dish = lambda x: ER * (1 - .085 * ss(iris, iris * .55, x)); V, F, U = ball([(x, float(dish(x))) for x in a]); a2 = T(0, iris * 1.18, 12); V2, F2, U2 = ball([(x, ER * (1.004 + .085 * float(ss(iris * 1.12, 0, x)))) for x in a2]); return (V, F, U), (V2, F2, U2)


def throat():
    """The gullet, from the back of the mouth down into the neck. V runs along it, 0 at the mouth to 1 in the dark; U round."""
    c = spline([(0, -1.20, 2.62), (0, -1.04, 2.1), (0, -.80, 1.4), (0, -.48, .2), (0, -.30, -1.1), (0, -.28, -2.5)], 34); m = len(c); t = T(0, 1, m); r = np.interp(t, [0, .10, .3, .6, .9, 1], [1.22, 1.20, 1.12, 1.03, .80, .06]); h = np.interp(t, [0, .10, .3, .6, .9, 1], [1.02, 1.04, 1.03, 1.0, .78, .06]) / r
    V, F, st = tube(c, r, 36, flat=h, cap1=True, shape=lambda a, i: 1 + .030 * np.sin(6 * a + i * .5) + .035 * math.sin(i * 1.45)); return V, F[:, ::-1], st


def parts(): return lids() + teeth() + tongue() + tree()
if __name__ == '__main__':
    P = parts(); import collections; c = collections.Counter(); [c.update({p['name']: len(p['F'])}) for p in P]; print(c, sum(c.values()))
