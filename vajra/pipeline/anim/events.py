"""Event times read off the finished curves: when a sole comes down and stays, when the weapon is fast and in front, how fast a loop covers ground."""
from check import *
def footfalls(D, P, tr, loop, fps, dur):
    W = P + tr[:, None]; so = soles(D, W); out = []; F = len(D)
    for s in 'LR':
        h = so[s][..., 1].min(1); n = F - 1 if loop else F; h = h[:n]; ext = np.concatenate([h, h, h]) if loop else h; o = n if loop else 0; floor = np.percentile(h, 4) if h.min() > .03 else max(h.min(), 0); lim = floor + .014; up = False; x = np.arange(len(ext))
        for i in range(1, len(ext)):
            if ext[i] > lim + .012: up = True
            if up and ext[i] <= lim:
                up = False; a, b = ext[i - 1], ext[i]; t = (i - 1 + (a - lim) / max(a - b, 1e-6) - o) / fps; hold = ext[i:min(i + max(2, int(.07 * fps)), len(ext))]
                if hold.max() < lim + .02 and -1e-6 <= t < (n / fps if loop else dur - .01): out.append([round(float(t), 3), s])
    return sorted(out)
def ground_speed(D, P, tr, fps): # how fast planted soles run backwards under the body: what the game must move to keep them still
    if np.ptp(tr, axis=0).max() > .05: d = tr[-1] - tr[0]; return float(np.linalg.norm(d[[0, 2]]) * fps / (len(D) - 1))
    so = soles(D, P); v = []
    for s in 'LR':
        q = so[s]; low = q[..., 1].min(); sp = -np.diff(q[..., [0, 2]], axis=0) * fps; on = (q[:-1, :, 1] < low + .012) & (q[1:, :, 1] < low + .012); [v.append(sp[i, k]) for i, k in zip(*np.nonzero(on))]
    return float(np.linalg.norm(np.median(np.array(v), 0))) if v else 0.
def swing(D, P, tr, fps, contact=None, s='R', wpn=True, lo=.35):
    """window in which the weapon's outer half moves fast through the front sector, around the contact"""
    g, t = weapon_line(D, P, s=s); p = (g + (t - g) * .8 if wpn else g) + tr; v = np.zeros(len(D)); v[1:] = np.linalg.norm(np.diff(p, axis=0), axis=-1) * fps; v[:-1] = np.maximum(v[:-1], v[1:]); q = p - tr; pk = v.max() if contact is None else v[max(0, int((contact - .1) * fps)):int((contact + .12) * fps) + 2].max(); on = (v > pk * lo) & (q[:, 2] > .12); c = int(round((contact if contact is not None else v.argmax() / fps) * fps)); c = min(c, len(on) - 1)
    if not on[c]: k = np.nonzero(on)[0]; c = k[np.argmin(np.abs(k - c))] if len(k) else c
    a = b = c
    while a > 0 and on[a - 1]: a -= 1
    while b < len(on) - 1 and on[b + 1]: b += 1
    return round(a / fps, 3), round(b / fps, 3), float(pk)
def whoosh(D, P, tr, fps, before, s='R'): # the swing is heard when it passes half its top speed
    g, t = weapon_line(D, P, s=s); v = np.linalg.norm(np.diff(t + tr, axis=0), axis=-1) * fps; i = int(before * fps) + 1; a = max(0, i - int(.24 * fps)); k = np.nonzero(v[a:i] > v[a:i].max() * .5)[0] + a; return round(float(k[0] / fps), 3) if len(k) else 0.
