"""What they still carry: twisted rope, corroded bronze, a water pot, torn cloth. Helpers on top of clay.Vol."""
from clay import *
def rope(v, P, r=.0062, strands=3, pitch=.030, k=.0008, op=ADD):
    """A laid rope of radius r along P."""
    P = resample(P, .003); T = np.gradient(P, axis=0); T /= np.maximum(1e-9, np.linalg.norm(T, axis=1, keepdims=True)); u = np.eye(3)[np.argmin(np.abs(T[0]))].astype(float); U = np.empty_like(P)
    for i in range(len(P)): u = u - T[i] * (u @ T[i]); u /= np.linalg.norm(u); U[i] = u
    W = np.cross(T, U); L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]); rs = r * (.56 if strands == 3 else .52); R = r - rs * .92
    for s in range(strands): a = L / pitch * 2 * np.pi + s * 2 * np.pi / strands; v.stroke(P + (np.cos(a) * R)[:, None] * U + (np.sin(a) * R)[:, None] * W, rs, k=k, op=op)
    return v
def ring(center, axis, ra, rb, n=40, turns=1., lift=0., wob=0., seed=0):
    """Loop round an axis: radii ra, rb, several turns climbing by lift each."""
    R = frame(axis, (0, 1, 0) if abs(unit(axis)[1]) < .9 else (0, 0, 1)); t = np.linspace(0, turns, int(n * turns) + 1); a = t * 2 * np.pi; rng = np.random.default_rng(seed); w = wob * np.sin(a * 1.7 + rng.random() * 6) + wob * .6 * np.sin(a * 2.9 + rng.random() * 6); return np.asarray(center) + np.outer(np.cos(a) * (ra + w), R[:, 0]) + np.outer(np.sin(a) * (rb + w), R[:, 1]) + np.outer((t - turns / 2) * lift + w, R[:, 2])
def knot(v, c, r=.0062, s=.013, seed=1, N=(0, 0, 1)):
    """An overhand lump with two short ends."""
    R = frame(N); t = np.linspace(0, 2 * np.pi, 60); P = np.stack([np.sin(t) + 2 * np.sin(2 * t), np.cos(t) - 2 * np.cos(2 * t), -np.sin(3 * t) * 1.3], 1) * s * .36; return rope(v, np.asarray(c) + P @ R.T, r, pitch=.028)
def lota(v, c, r=.045, R=None):
    """The round water pot every traveller carries. r: belly radius."""
    q = r / .5; prof = np.array([(.0, -.46), (.16, -.46), (.30, -.42), (.43, -.27), (.50, -.05), (.47, .14), (.36, .29), (.24, .37), (.215, .43), (.24, .49), (.335, .545), (.345, .565), (.31, .575), (.215, .52), (.18, .44), (.19, .36), (.31, .26), (.42, .12), (.445, -.05), (.38, -.24), (.24, -.37), (.0, -.40)]) * [q, q]
    v.lathe(c, prof, k=.001, R=R, rd=.0004); [v.lathe(c, [(a * q, (y - b) * q), ((a + b) * q, y * q), (a * q, (y + b) * q)], k=.001, R=R, rd=.0008) for a, y, b in ((.495, -.02, .018), (.475, .10, .014), (.225, .40, .014))]; return v
