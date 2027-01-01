"""Grow the banyan: fused trunk stems that run on into limbs, space colonisation for the crown, prop roots, buttress roots gripping stones.
Pure numpy; returns chains for sdf.py plus tubes, hanging strands and leaf anchors."""
import numpy as np
from geo import *

FRONT = np.pi / 2      # azimuth of +Z in (cos,sin)->(x,z)


def dirv(az, el):
    return np.array([np.cos(az) * np.cos(el), np.sin(el), np.sin(az) * np.cos(el)])


def wander(n, amp, corr, g):
    x = g.normal(size=n + 40)
    k = np.exp(-np.arange(20) / corr)
    y = np.convolve(x, k)[20:20 + n]
    return amp * y / np.sqrt((k * k).sum())


def crown_R(az):
    return 15.7 * (1 + 0.07 * np.sin(2 * az + 0.7) + 0.06 * np.sin(3 * az + 2.1) + 0.03 * np.sin(7 * az))


def grow(seed=5):
    g = rng(seed)
    out = dict(stems=[], limbs=[], roots=[], pillars=[], hang=[], rocks=[])
    # ------------------------------------------------ limbs flowing out of trunk stems
    azs = np.linspace(0, TAU, 9)[:-1] + g.uniform(-0.18, 0.18, 8) + 0.25
    nodes, rad, par = [], [], []                     # skeleton nodes for colonisation

    def add_chain(path, r, parent=-1):
        ids = []
        for i, p in enumerate(path):
            nodes.append(p); rad.append(r[i]); par.append(parent if i == 0 else len(nodes) - 2)
            ids.append(len(nodes) - 1)
        return ids

    limbs = []
    lens = [13.5, 15.0, 12.0, 15.5, 13.0, 14.5, 12.5, 15.0]
    for i, az in enumerate(azs):
        r0 = g.uniform(1.62, 1.95)
        tw = g.uniform(-0.22, 0.28)
        rb = g.uniform(0.62, 0.86)
        ys = np.array([-0.5, 0.0, 0.5, 1.2, 2.0, 2.9, 3.7, 4.4])
        rr = r0 * np.array([1.34, 1.16, 1.03, 0.95, 0.88, 0.82, 0.8, 0.86]) + wander(8, 0.07, 2, g)
        aa = az - tw * (1 - ys / 4.4) + wander(8, 0.05, 2, g)
        st = np.stack([np.cos(aa) * rr, ys, np.sin(aa) * rr], 1)
        # march the limb
        L = lens[i]
        n = int(L / 0.55)
        w1, w2 = wander(n, 0.34, 3, g), wander(n, 0.2, 3, g)
        p = st[-1].copy(); path = []
        e0 = g.uniform(0.75, 1.0); e1 = g.uniform(0.02, 0.2)
        a = az
        for k in range(n):
            u = k / n
            el = e0 * np.exp(-u * 4.2) + e1 + w2[k] * (0.4 + u)
            if u > 0.6:
                el += 0.35 * (u - 0.6)
            a2 = a + w1[k] * (0.35 + 0.65 * u)
            p = p + dirv(a2, el) * 0.55
            path.append(p.copy())
        limb = np.vstack([st, path])
        nl = len(limb)
        u = np.clip((np.arange(nl) - 7) / (nl - 8), 0, 1)
        rl = np.where(np.arange(nl) < 7, np.interp(ys_i(np.arange(nl)), [0, 2, 7], [rb * 1.35, rb, rb * 0.86]), rb * 0.86 * (1 - u) ** 0.85 + 0.1)
        limbs.append((limb, rl))
    # leaders
    for i in range(5):
        az = i * TAU / 5 + 0.5 + g.uniform(-0.3, 0.3)
        n = 25
        w1, w2 = wander(n, 0.5, 3, g), wander(n, 0.22, 3, g)
        st = np.array([[np.cos(az) * 0.95, y, np.sin(az) * 0.95 - 0.35] for y in (-0.4, 1.0, 2.5, 4.0)])
        p = st[-1].copy(); path = []
        for k in range(n):
            u = k / n
            el = 1.32 - 0.62 * u + w2[k]
            p = p + dirv(az + w1[k], el) * 0.6
            path.append(p.copy())
        limb = np.vstack([st, path])
        u = np.clip((np.arange(len(limb)) - 3) / (len(limb) - 4), 0, 1)
        limbs.append((limb, 0.74 * (1 - u) ** 0.8 + 0.09))
    anchors = []
    for limb, rl in limbs:
        limb = resample(limb, step=0.45)
        # radii re-interpolated on arc length
        rl = np.interp(np.linspace(0, 1, len(limb)), np.linspace(0, 1, len(rl)), rl)
        ids = add_chain(limb, rl)
        out['limbs'].append((limb, rl))
        anchors.append(ids)
        # secondaries
        s = arclen(limb)
        side = 1 if g.random() < 0.5 else -1
        t = g.uniform(6.6, 7.8)
        while t < s[-1] - 1.2:
            j = int(np.searchsorted(s, t))
            T = norm(limb[min(j + 1, len(limb) - 1)] - limb[j - 1])
            az0 = np.arctan2(T[2], T[0]); el0 = np.arcsin(np.clip(T[1], -1, 1))
            up = g.random() < 0.42
            a = az0 + side * (g.uniform(0.25, 0.6) if up else g.uniform(0.6, 1.1)); el = el0 * 0.5 + (g.uniform(0.65, 1.1) if up else g.uniform(0.02, 0.4))
            Ls = g.uniform(3.6, 6.8) * (1.15 - 0.45 * t / s[-1])
            n = int(Ls / 0.45)
            w1, w2 = wander(n, 0.4, 3, g), wander(n, 0.25, 3, g)
            p = limb[j].copy(); q = [p.copy()]
            for k in range(n):
                p = p + dirv(a + w1[k] * (0.3 + k / n), el * (1 - 0.45 * k / n) + w2[k]) * 0.45
                q.append(p.copy())
            r1 = min(rl[j] * g.uniform(0.5, 0.66), 0.3)
            rs = r1 * (1 - np.linspace(0, 1, len(q))) ** 0.8 + 0.045
            add_chain(q[1:], rs[1:], ids[j])
            out['limbs'].append((np.array(q), rs))
            side = -side
            t += g.uniform(1.5, 2.6)

    nd = np.array(nodes)
    # ------------------------------------------------ crown by space colonisation
    N = 5200
    A = []
    while len(A) < N:
        q = g.uniform([-18.5, 5.4, -18.5], [18.5, 22.4, 18.5], (N * 4, 3))
        az = np.arctan2(q[:, 2], q[:, 0]); rho = np.hypot(q[:, 0], q[:, 2])
        top = 21.6 + 0.8 * vnoise(np.stack([q[:, 0] * 0.22, q[:, 2] * 0.22], -1))
        k = np.sqrt((rho / crown_R(az)) ** 2 + (np.maximum(q[:, 1] - 7.2, 0) / (top - 7.2)) ** 2)
        lump = 0.09 * vnoise(q * 0.42)
        under = 5.9 + 2.4 * np.exp(-((rho - 9.5) / 5.5) ** 2)       # hollow belly, skirts lower at the rim
        ok = (k < 1 + lump) & (k > 0.5) & (q[:, 1] > under) & (g.random(len(q)) < (k ** 3))
        A += list(q[ok])
    A = np.array(A[:N])
    di, dk, step = 4.2, 0.95, 0.42
    pos, pa = list(nd), list(par)
    fixed = len(nd)
    best = np.full(len(A), 1e9); bi = np.zeros(len(A), int)
    new = np.arange(len(nd))
    alive = np.ones(len(A), bool)
    grown = np.zeros(200000, int)
    for it in range(90):
        Pn = np.array([pos[i] for i in new])
        for c in range(0, len(Pn), 512):
            d = np.linalg.norm(A[:, None] - Pn[None, c:c + 512], axis=2)
            j = d.argmin(1); m = d[np.arange(len(A)), j]
            b = m < best
            best[b] = m[b]; bi[b] = new[c + j[b]]
        alive &= best > dk
        act = alive & (best < (di if it > 3 else 7))
        if not act.any():
            break
        ii = bi[act]
        V = norm(A[act] - np.array(pos)[ii])
        S = np.zeros((len(pos), 3))
        for k in range(3):
            S[:, k] = np.bincount(ii, V[:, k], len(pos))
        gi = np.flatnonzero(np.abs(S).sum(1) > 1e-6)
        gi = gi[grown[gi] < 3]
        new = []
        for i in gi:
            p0 = pos[i]
            inert = norm(p0 - pos[pa[i]]) if pa[i] >= 0 else np.zeros(3)
            d = norm(norm(S[i]) + 0.45 * inert + np.array([0, 0.08, 0]) + g.normal(0, 0.2, 3))
            pos.append(p0 + d * step); pa.append(i); grown[i] += 1
            new.append(len(pos) - 1)
        new = np.array(new, int)
        if not len(new):
            break
    pos = np.array(pos); pa = np.array(pa)
    n = len(pos)
    # pipe model radii
    kids = np.bincount(pa[pa >= 0], minlength=n)
    e = 2.05
    q = np.where(kids == 0, 0.011 ** e, 0.0)
    for i in range(n - 1, -1, -1):
        if pa[i] >= 0:
            q[pa[i]] += q[i]
    r = np.maximum(q ** (1 / e), 0.011)
    r[:fixed] = np.maximum(r[:fixed], np.array(rad))
    r[fixed:] = np.minimum(r[fixed:], 0.6)
    # chains from the grown part: follow the thickest child
    ch = [[] for _ in range(n)]
    for i in range(fixed, n):
        ch[pa[i]].append(i)
    twigs = []
    stack = [(i, c) for i in range(fixed) for c in ch[i]]
    while stack:
        p0, c = stack.pop()
        ids = [p0, c]
        while ch[ids[-1]]:
            cs = sorted(ch[ids[-1]], key=lambda k: -r[k])
            for o in cs[1:]:
                stack.append((ids[-1], o))
            ids.append(cs[0])
        P = pos[ids].copy()
        for _ in range(2):
            P[1:-1] = 0.5 * P[1:-1] + 0.25 * (P[:-2] + P[2:])
        rr = r[ids].copy(); rr[0] = min(rr[0], rr[1] * 1.6)
        twigs.append(dict(P=P, r=rr, ids=ids, root=p0 < fixed))
    out['twigs'] = twigs
    out['pos'], out['r'], out['fixed'] = pos, r, fixed
    # ------------------------------------------------ prop roots
    cand = []
    for li, (P, rl) in enumerate(out['limbs']):
        for p, rr in zip(P, rl):
            rho = np.hypot(p[0], p[2])
            if 3.3 < rho < 14.6 and rr > 0.085 and 3.8 < p[1] < 11.5:
                cand.append((p, rr, rho))
    g.shuffle(cand)
    cand.sort(key=lambda c: -c[1] + g.uniform(0, 0.35))
    used = []
    for p, rr, rho in cand:
        az = np.arctan2(p[2], p[0])
        dfront = abs((az - FRONT + np.pi) % TAU - np.pi)
        if dfront < 0.26 and rho < 12:                 # leave the way in from the south open
            continue
        if any(np.hypot(p[0] - u[0], p[2] - u[2]) < 1.55 for u in used):
            continue
        big = rho < 9.5 and rr > 0.3 and sum(u[3] > 0.3 for u in used) < 6
        R = g.uniform(0.32, 0.46) if big else np.clip(rr * g.uniform(0.35, 0.75), 0.06, 0.24)
        used.append((p[0], p[1], p[2], R))
        ns = int(g.integers(5, 8)) if big else int(g.integers(2, 5)) if R > 0.1 else int(g.integers(1, 3))
        H = p[1]
        lean = g.normal(0, 0.05, 2) * H
        tw = g.uniform(-1.6, 1.6)
        strands = []
        for k in range(ns):
            m = max(8, int(H / 0.42))
            y = np.linspace(H + rr * 0.1, -0.35, m)
            u = 1 - np.clip(y / H, 0, 1)                       # 0 at limb, 1 at ground
            a = k * TAU / ns + tw * u + wander(m, 0.35, 3, g)
            off = R * (0.62 if ns > 1 else 0.0) * (0.85 + 0.25 * np.cos(u * 5 + k)) + R * 1.7 * smoothstep(0.86, 1.0, u) ** 1.5 * g.uniform(0.35, 1.3) + R * 0.8 * smoothstep(0.12, 0, u)
            wx, wz = wander(m, 0.05, 5, g), wander(m, 0.05, 5, g)
            x = p[0] + lean[0] * u + np.cos(a) * off + wx * np.sin(np.pi * u)
            z = p[2] + lean[1] * u + np.sin(a) * off + wz * np.sin(np.pi * u)
            rs = R * (0.6 if ns > 1 else 1.0) * g.uniform(0.7, 1.2) * (0.92 - 0.22 * np.sin(np.pi * u) + 0.35 * smoothstep(0.85, 1, u) + 0.5 * smoothstep(0.1, 0, u))
            strands.append((np.stack([x, y, z], 1), np.maximum(rs, 0.028)))
        out['pillars'].append(dict(p=p, R=R, strands=strands, lean=lean))
        if len(used) >= 40:
            break
    # ------------------------------------------------ fused aerial strands clinging to the trunk
    for i in range(58):
        az = g.uniform(0, TAU)
        if abs((az - FRONT + np.pi) % TAU - np.pi) < 0.22:
            az += 0.5
        m = 14
        y = np.linspace(g.uniform(3.6, 5.4), -0.35, m)
        a = az + wander(m, 0.17, 3, g) + g.choice([-1, 1]) * g.uniform(0.0, 0.62) * np.linspace(0, 1, m)
        rr = np.interp(y, [-0.4, 0.2, 1.0, 2.4, 3.6, 5.4], [2.95, 2.62, 2.36, 2.17, 2.1, 2.35]) + wander(m, 0.09, 3, g)
        P = np.stack([np.cos(a) * rr, y, np.sin(a) * rr], 1)
        rs = (g.uniform(0.06, 0.13) if i % 3 else g.uniform(0.13, 0.25)) * (1 + 0.5 * smoothstep(0.6, 0, y)) * (1 + 0.15 * wander(m, 1, 2, g))
        out['stems'].append((resample(P, step=0.3), rs))
    # ------------------------------------------------ gripped stones, then buttress roots that ride over them
    rk = []
    for az, rho, s in ((0.35, 4.3, 0.95), (1.05, 4.9, 0.62), (2.35, 4.4, 1.05), (3.5, 4.1, 0.75), (4.35, 4.8, 1.15), (5.45, 4.4, 0.8), (2.0, 5.6, 0.45), (5.0, 6.3, 0.55)):
        rk.append(dict(c=np.array([np.cos(az) * rho, s * 0.22, np.sin(az) * rho]), s=s, sq=np.array([1.15, 0.72, 0.95]), seed=int(az * 100)))
    out['rocks'] = rk

    def rock_h(x, z):
        h = -9.0
        for q in rk:
            dx, dz = (x - q['c'][0]) / (q['s'] * q['sq'][0]), (z - q['c'][2]) / (q['s'] * q['sq'][2])
            d = dx * dx + dz * dz
            if d < 1:
                h = max(h, q['c'][1] + q['s'] * q['sq'][1] * np.sqrt(1 - d))
        return h

    def root(az, r0, crest, L, rad0, depth=0, p0=None, a0=None):
        n = int(L / 0.24)
        w = wander(n, 0.55 if depth == 0 else 0.75, 5, g)
        p = np.array([np.cos(az) * r0, 0.0, np.sin(az) * r0]) if p0 is None else p0.copy()
        a = az if a0 is None else a0
        P, R, F = [], [], []
        for k in range(n):
            u = k / (n - 1)
            dist = k * 0.24
            rad = rad0 * (1 - u) ** 0.75 + 0.022
            base = crest * np.exp(-dist / 1.15) if depth == 0 else 0.0
            y = base + rad * 0.18 - 0.1 * u + 0.05 * np.sin(dist * 1.7 + az * 9) * (dist > 1.2)
            h = rock_h(p[0], p[2])
            if h > y - rad:
                y = max(y, h + rad * 0.45)
            P.append([p[0], y, p[2]]); R.append(rad); F.append(max(0, y + 0.25) if base > 0.12 else 0.0)
            a_ = a + w[k] * (0.15 + u)
            p = p + np.array([np.cos(a_), 0, np.sin(a_)]) * 0.24
            if depth < 2 and k > 5 and g.random() < (0.075 if depth == 0 else 0.05) and u < 0.8:
                s = g.choice([-1, 1])
                root(az, 0, 0, L * (1 - u) * g.uniform(0.5, 0.9) + 0.8, rad * g.uniform(0.5, 0.75), depth + 1, np.array([p[0], 0, p[2]]), a_ + s * g.uniform(0.4, 0.9))
        P = np.array(P); R = np.array(R)
        y = P[:, 1].copy()
        for _ in range(3):
            y[1:-1] = np.maximum(0.25 * (y[:-2] + y[2:]) + 0.5 * y[1:-1], y[1:-1] - 0.06)
        P[:, 1] = y
        P[-1, 1] -= 0.12
        out['roots'].append((P, R, np.array(F)))

    for i in range(17):
        az = i * TAU / 17 + g.uniform(-0.12, 0.12)
        root(az, g.uniform(1.5, 1.9), g.uniform(0.75, 1.9), g.uniform(4.5, 9.5), g.uniform(0.17, 0.34))
    # ------------------------------------------------ hanging strands
    hc = []
    for P, rl in out['limbs']:
        for p, rr in zip(P, rl):
            rho = np.hypot(p[0], p[2])
            if rho > 2.6 and p[1] > 4.2 and rr > 0.05:
                hc.append((p, rr))
    idx = g.choice(len(hc), min(len(hc), 118), replace=False)
    for i in idx:
        p, rr = hc[i]
        dfront = abs(p[0]) < 1.6 and 2 < p[2] < 14
        for k in range(int(g.integers(3, 9))):
            b = p + np.array([g.normal(0, 0.16), -rr * 0.75, g.normal(0, 0.16)])
            Lh = min(g.gamma(2.2, 0.95) + 0.5, p[1] - (2.6 if dfront else 0.5))
            out['hang'].append((b, Lh, g.uniform(0.006, 0.024), int(g.integers(1 << 30))))
    return out


def ys_i(i):
    return np.asarray(i, float)


if __name__ == '__main__':
    import time
    t = time.time(); o = grow()
    print({k: (len(v) if hasattr(v, '__len__') else v) for k, v in o.items()}, time.time() - t)
    P = o['pos']; print(P.min(0), P.max(0)); print('twig nodes', sum(len(t['P']) for t in o['twigs']), 'chains', len(o['twigs']))
    r = np.concatenate([t['r'] for t in o['twigs']]); print(np.percentile(r, [5, 50, 90, 99]))
