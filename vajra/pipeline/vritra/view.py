"""Pictures of game meshes with their maps, shaded with the frame three.js uses. Library: View([part..]).shot(...)
part: dict(V, N, UV, F, col, nrm, arm, emi (images or None), tint, spec)."""
import math, numpy as np
from PIL import Image
from look import Scene
F4 = np.float32
def im(p, lin=False, size=None):
    a = Image.open(p).convert('RGB'); a = a.resize((size, size), Image.BOX) if size else a; a = np.asarray(a, F4) / 255; return a ** 2.2 if not lin else a
def bil(T, uv):
    n, m = T.shape[:2]; x = (uv[:, 0] % 1) * m - .5; y = (uv[:, 1] % 1) * n - .5; p = np.floor(x).astype(int); q = np.floor(y).astype(int); f = (x - p)[:, None].astype(F4); g = (y - q)[:, None].astype(F4); a = T[q % n, p % m]; b = T[q % n, (p + 1) % m]; c = T[(q + 1) % n, p % m]; d = T[(q + 1) % n, (p + 1) % m]; return (a * (1 - f) + b * f) * (1 - g) + (c * (1 - f) + d * f) * g
class View:
    def __init__(s, parts):
        s.p = parts; off = 0; V, F, M, st = [], [], [], []
        for i, p in enumerate(parts): V.append(np.asarray(p['V'], F4)); F.append(np.asarray(p['F'], np.int64) + off); M.append(np.full(len(p['F']), i)); st.append(off); off += len(p['V'])
        s.V = np.concatenate(V); s.F = np.concatenate(F).astype(np.int32); s.M = np.concatenate(M); s.N = np.concatenate([np.asarray(p['N'], F4) for p in parts]); s.U = np.concatenate([np.asarray(p['UV'], F4) for p in parts]); s.sc = Scene(s.V, s.F)
    def surf(s, tri, u, v, fine=True):
        f = s.F[tri]; b = np.stack([1 - u - v, u, v], 1)[..., None].astype(F4); P = (s.V[f] * b).sum(1); N = (s.N[f] * b).sum(1); N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-9; U = (s.U[f] * b).sum(1); n = len(tri); C = np.full((n, 3), .3, F4); R = np.full(n, .7, F4); A = np.ones(n, F4); E = np.zeros((n, 3), F4); O = N.copy(); S = np.full(n, .04, F4); m = s.M[tri]
        for i in np.unique(m):
            k = m == i; p = s.p[i]; t = np.array(p.get('tint', (1, 1, 1)), F4); C[k] = bil(p['col'], U[k]) * t if p.get('col') is not None else t
            if p.get('arm') is not None: a = bil(p['arm'], U[k]); A[k] = a[:, 0]; R[k] = a[:, 1]
            else: R[k] = p.get('rough', .6)
            if p.get('emi') is not None: E[k] = bil(p['emi'], U[k]) * p.get('glow', 1.)
            S[k] = p.get('spec', .04)
            if p.get('nrm') is not None and fine:
                q = bil(p['nrm'], U[k]) * 2 - 1; g = f[k]; d1, d2 = s.V[g[:, 1]] - s.V[g[:, 0]], s.V[g[:, 2]] - s.V[g[:, 0]]; w1, w2 = s.U[g[:, 1]] - s.U[g[:, 0]], s.U[g[:, 2]] - s.U[g[:, 0]]; D = w1[:, 0] * w2[:, 1] - w2[:, 0] * w1[:, 1]; D = np.where(np.abs(D) < 1e-14, 1e-14, D)[:, None]; pu = (d1 * w2[:, 1:] - d2 * w1[:, 1:]) / D; pv = (d2 * w1[:, :1] - d1 * w2[:, :1]) / D; n_ = N[k]; T = np.cross(pv, n_); B = np.cross(n_, pu); sg = np.where((T * pu).sum(1) >= 0, 1., -1.)[:, None]; L = sg / np.sqrt(np.maximum((T * T).sum(1), (B * B).sum(1)) + 1e-20)[:, None]; r = T * L * q[:, :1] + B * L * q[:, 1:2] + n_ * q[:, 2:]; O[k] = r / (np.linalg.norm(r, axis=1, keepdims=True) + 1e-9)
        return P, N, O, C, R, A, E, S
    def shot(s, az, el, c, width, size=(900, 900), light=(-.55, .5, .6), sun=(4.2, 3.5, 2.7), sky=(.42, .52, .70), ground=(.20, .17, .14), fov=28, ao=8, soft=.02, fog=None, bg=((.34, .40, .50), (.62, .58, .54)), ss_=1, expo=1., seed=0):
        W, H = size[0] * ss_, size[1] * ss_; a, e = math.radians(az), math.radians(el); f = np.array([math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e)]); rt = np.array([math.cos(a), 0, -math.sin(a)]); up = np.cross(f, rt); dist = width / (2 * math.tan(math.radians(fov / 2))); eye = np.asarray(c, float) + f * dist; px = width / W; y, x = np.mgrid[0:H, 0:W]; D = -f * dist + ((x.ravel() + .5 - W / 2) * px)[:, None] * rt + ((H / 2 - y.ravel() - .5) * px)[:, None] * up; D = (D / np.linalg.norm(D, axis=1, keepdims=True)).astype(F4); O = np.broadcast_to(eye.astype(F4), D.shape); tri, t, u, v = s.sc.hit(O, D); ok = tri >= 0; l = light[0] * rt + light[1] * np.array([0, 1, 0]) + light[2] * f; l /= np.linalg.norm(l); rng = np.random.default_rng(seed)
        def env(d): k = np.clip(d[:, 1:2] * .9 + .35, 0, 1); q = np.array(ground) * (1 - k) + np.array(sky) * k; return q + np.clip((d @ l)[:, None], 0, 1) ** 24 * np.array(sun) * .12
        g = (y.ravel() / H)[:, None]; I = np.array(bg[0]) * (1 - g) + np.array(bg[1]) * g; I = I.astype(F4); P, Ng, N, C, R, A, E, S = s.surf(tri[ok], u[ok], v[ok]); d = D[ok]; V_ = -d; flip = (Ng * V_).sum(1) < 0; Ng[flip] *= -1; N[flip] *= -1; eps = .004 * width / 4; P0 = P + Ng * eps; nl = np.clip(N @ l, 0, 1) * (Ng @ l > -.1); sh = np.zeros(len(P), F4); k = nl > 0
        for i in range(2): L = l + rng.normal(0, soft, (int(k.sum()), 3)); sh[k] += (np.asarray(s.sc.block(P0[k], L)) < 0) * .5
        amb = np.zeros((len(P), 3), F4)
        for i in range(ao): r = rng.normal(size=P.shape); r /= np.linalg.norm(r, axis=1, keepdims=True); r += N * 1.001; r /= np.linalg.norm(r, axis=1, keepdims=True); amb += env(r) * (np.asarray(s.sc.block(P0, r)) < 0)[:, None] + .035
        amb = amb / ao * (A[:, None] ** .6); al2 = np.clip(R, .06, 1) ** 4; h = l + V_; h /= np.linalg.norm(h, axis=1, keepdims=True); nh = np.clip((N * h).sum(1), 0, 1); nv = np.clip((N * V_).sum(1), .05, 1); vh = np.clip((V_ * h).sum(1), 0, 1); Dg = al2 / (math.pi * (nh * nh * (al2 - 1) + 1) ** 2); kk = (R + 1) ** 2 / 8; G = 1 / (4 * (nl * (1 - kk) + kk) * (nv * (1 - kk) + kk)); Fr = S + (1 - S) * (1 - vh) ** 5; spec = np.clip(Dg * G * Fr, 0, 30) * nl * sh; rf = d - 2 * (d * N).sum(1, keepdims=True) * N; occ = np.asarray(s.sc.block(P0, rf)) < 0; er = (S + (np.maximum(1 - R, S) - S) * (1 - nv) ** 5) * (1 - .6 * R); col = C * ((nl * sh)[:, None] * np.array(sun) / math.pi * 1.9 + amb) + spec[:, None] * np.array(sun) + env(rf) * (er * (occ * .9 + .1) * A)[:, None] + E
        if fog: k = 1 - np.exp(-np.clip(t[ok] - fog[0], 0, None) * fog[1]); col = col * (1 - k[:, None]) + np.array(bg[1]) * k[:, None]
        I[ok] = col; I = I.reshape(H, W, 3) * expo; I = I * .75; I = (I * (2.51 * I + .03)) / (I * (2.43 * I + .59) + .14); I = Image.fromarray((np.clip(I, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)); return I.resize(size, Image.BOX) if ss_ > 1 else I
def row(ims, out):
    W = Image.new('RGB', (sum(i.width for i in ims), max(i.height for i in ims))); x = 0
    for i in ims: W.paste(i, (x, 0)); x += i.width
    W.save(out)
