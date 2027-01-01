import numpy as np; from geo import nz
def tube_grid(X, r, k): # tube along X as a grid (k + 1 rows round, len(X) columns along)
    X = np.asarray(X, 'f8'); T = nz(np.gradient(X, axis=0)); ref = np.array([0, 0, 1.]) if abs(T[0][2]) < .9 else np.array([1., 0, 0]); n = nz(ref - T[0] * (ref @ T[0])); N = []
    for t in T: n = nz(n - t * (n @ t)); N.append(n)
    N = np.array(N); b = np.cross(T, N); a = np.linspace(0, 2 * np.pi, k + 1)[None]; r = np.broadcast_to(np.asarray(r, 'f8'), len(X))[:, None, None]; return np.swapaxes(X[:, None] + r * (np.cos(a)[..., None] * N[:, None] + np.sin(a)[..., None] * b[:, None]), 0, 1)
