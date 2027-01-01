"""A z-buffer look at posed meshes in seconds, no renderer needed: base colour, normal, roughness, metal, AO and glow under three lights and a gradient sky.
    python quick.py out.png boss=<boss> [az=20,110,200] [el=3] [at=0,1.8,0] [dist=8] [lens=50] [size=420x760] [mood=studio|night|dusk] [ss=1] [tex=0] [stack=0|1] posed.npz ..."""
import sys, os, numpy as np
from numba import njit
from PIL import Image
from cfg import *
OUT = f'{TMP}/out'
@njit(fastmath=True)
def raster(S, Z, V, UV, Nw, mat, I, W, H, zb, out_uv, out_n, out_t, out_b, out_m, alpha, acut):
    for t in range(len(I)):
        a, b, c = I[t]
        if Z[a] < .1 or Z[b] < .1 or Z[c] < .1: continue
        x0, y0, x1, y1, x2, y2 = S[a, 0], S[a, 1], S[b, 0], S[b, 1], S[c, 0], S[c, 1]; ar = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
        if abs(ar) < 1e-9: continue
        du1, dv1, du2, dv2 = UV[b, 0] - UV[a, 0], UV[b, 1] - UV[a, 1], UV[c, 0] - UV[a, 0], UV[c, 1] - UV[a, 1]; de = du1 * dv2 - du2 * dv1; de = 1. if de > 0 else -1. if de < 0 else 0.
        for y in range(max(0, int(min(y0, y1, y2))), min(H, int(max(y0, y1, y2)) + 2)):
            for x in range(max(0, int(min(x0, x1, x2))), min(W, int(max(x0, x1, x2)) + 2)):
                px, py = x + .5, y + .5; w1 = ((px - x0) * (y2 - y0) - (x2 - x0) * (py - y0)) / ar; w2 = ((x1 - x0) * (py - y0) - (px - x0) * (y1 - y0)) / ar; w0 = 1 - w1 - w2
                if w0 < 0 or w1 < 0 or w2 < 0: continue
                iz = w0 / Z[a] + w1 / Z[b] + w2 / Z[c]
                if iz <= zb[y, x]: continue
                q0, q1, q2 = w0 / Z[a] / iz, w1 / Z[b] / iz, w2 / Z[c] / iz; u = UV[a, 0] * q0 + UV[b, 0] * q1 + UV[c, 0] * q2; v = UV[a, 1] * q0 + UV[b, 1] * q1 + UV[c, 1] * q2
                if acut > 0 and alpha[int((v - np.floor(v)) * alpha.shape[0]) % alpha.shape[0], int((u - np.floor(u)) * alpha.shape[1]) % alpha.shape[1]] < acut: continue
                zb[y, x] = iz; out_uv[y, x, 0] = u; out_uv[y, x, 1] = v; out_m[y, x] = mat
                for k in range(3): out_n[y, x, k] = Nw[a, k] * q0 + Nw[b, k] * q1 + Nw[c, k] * q2; e1, e2 = V[b, k] - V[a, k], V[c, k] - V[a, k]; out_t[y, x, k] = (e1 * dv2 - e2 * dv1) * de; out_b[y, x, k] = (e2 * du1 - e1 * du2) * de
unit = lambda a: a / np.maximum(1e-9, np.linalg.norm(a, axis=-1, keepdims=True))
MOOD = dict(studio=(((-.55, .55, .63), (1, .96, .9), 2.6), ((.8, .3, .0), (.7, .85, 1.1), 2.2), (.55, .60, .68), (.32, .32, .32), (.16, .15, .14)), night=(((-.5, -.10, .8), (1, .46, .14), 3.2), ((.7, .6, -.35), (.35, .62, .85), 2.6), (.030, .055, .075), (.16, .075, .030), (.050, .022, .009)), dusk=(((-.55, -.05, .7), (1, .62, .30), 1.9), ((.6, .5, -.5), (.30, .45, .85), 2.2), (.10, .16, .30), (.15, .15, .20), (.06, .045, .035)))
def look(path, az, at, dist, lens, W, H, tex, el=3., mood='studio'):
    z = np.load(path); el = np.radians(el); a = np.radians(az); e = np.array(at) + dist * np.array([np.sin(a) * np.cos(el), np.sin(el), np.cos(a) * np.cos(el)]); f = (np.array(at) - e) / dist; r = unit(np.cross(f, [0, 1, 0])); u = np.cross(r, f); k = lens / 36 * max(W, H); zb = np.zeros((H, W)); ou = np.zeros((H, W, 2)); on, ot, ob = [np.zeros((H, W, 3)) for _ in range(3)]; om = np.full((H, W), -1); keys = sorted({q.split('|')[0] for q in z.files}); one = np.ones((1, 1), np.float32)
    for i, n in enumerate(keys):
        V, I = z[n + '|V'].astype(float), z[n + '|I']; UV = z[n + '|UV'].astype(float) if n + '|UV' in z.files else np.zeros((len(V), 2)); d = V - e; Z = d @ f; S = np.stack([W / 2 + k * (d @ r) / np.maximum(Z, .1), H / 2 - k * (d @ u) / np.maximum(Z, .1)], 1); N = z[n + '|N'].astype(float) if n + '|N' in z.files else None
        if N is None: fn = np.cross(V[I[:, 1]] - V[I[:, 0]], V[I[:, 2]] - V[I[:, 0]]); N = np.zeros_like(V); [np.add.at(N, I[:, c], fn) for c in range(3)]; N = unit(N)
        T = tex(n, 'col'); A = T[..., 3].astype(np.float32) / 255 if T is not None and T.shape[2] == 4 else None; raster(S, Z, V, UV, N, i, I.astype(np.int64), W, H, zb, ou, on, ot, ob, om, A if A is not None else one, .42 if A is not None else 0.)
    y, x = np.mgrid[:H, :W]; hit = om >= 0; vw = -unit(f + r * ((x + .5 - W / 2) / k)[..., None] - u * ((y + .5 - H / 2) / k)[..., None]); on = np.where(((on * vw).sum(2) < 0)[..., None], -on, on); on = unit(on); base = np.full((H, W, 3), .45); emi = np.zeros((H, W, 3)); orm = np.ones((H, W, 3)) * [1, .6, 0]
    for i, n in enumerate(keys):
        m = om == i; uv = ou[m] % 1; g = lambda kind: (lambda T: None if T is None else T[(uv[:, 1] * T.shape[0]).astype(int) % T.shape[0], (uv[:, 0] * T.shape[1]).astype(int) % T.shape[1]] / 255.)(tex(n, kind))
        if not m.any(): continue
        if any(q in n for q in ('slag', 'hot', 'eye', 'gem')): emi[m] = np.array([1, .42, .10]) * 1.6; base[m] = .02
        elif tex(n, 'col') is not None:
            base[m] = g('col')[:, :3] ** 2.2; q = g('nrm'); o = g('orm')
            if o is not None: orm[m] = o[:, :3]
            if q is not None: q = q[:, :3] * 2 - 1; s = np.maximum(np.linalg.norm(ot[m], axis=1), np.linalg.norm(ob[m], axis=1))[:, None] + 1e-12; on[m] = unit(ot[m] / s * q[:, :1] + ob[m] / s * -q[:, 1:2] * -1 + on[m] * q[:, 2:3])
            q = g('emi')
            if q is not None: emi[m] = q[:, :3] ** 2.2 * np.array([1, .34, .07]) * 2.2
        elif n.startswith('M_'): base[m] = (.42, .27, .12); orm[m] = (1, .35, 1)
    K1, K2, sky, hor, gnd = MOOD[mood]; ao, ro, me = orm[..., :1], np.clip(orm[..., 1:2], .05, 1), orm[..., 2:3]; F0 = .04 * (1 - me) + base * me; dif = base * (1 - me); nv = np.clip((on * vw).sum(2, keepdims=True), 1e-3, 1); L = np.zeros((H, W, 3))
    for d, c, p in (K1, K2):
        l = unit(r * d[0] + u * d[1] - f * d[2]); h = unit(l + vw); nl = np.clip(on @ l, 0, 1)[..., None]; nh = np.clip((on * h).sum(2, keepdims=True), 0, 1); a2 = ro ** 4; D = a2 / (np.pi * (nh ** 2 * (a2 - 1) + 1) ** 2); gk = (ro + 1) ** 2 / 8; G = nl / (nl * (1 - gk) + gk) * nv / (nv * (1 - gk) + gk); Fr = F0 + (1 - F0) * (1 - np.clip((h * vw).sum(2, keepdims=True), 0, 1)) ** 5; L += (dif / np.pi + D * G * Fr / (4 * nl * nv + 1e-3)) * nl * np.array(c) * p
    sky, hor, gnd = map(np.array, (sky, hor, gnd)); env = lambda d, q: (lambda y: np.where(y > 0, hor + (sky - hor) * np.abs(y) ** (.6 + 0 * q), hor + (gnd - hor) * np.abs(y) ** .5))(d[..., 1:2]); R_ = 2 * nv * on - vw; rs = unit(R_ * (1 - ro ** 2) + on * ro ** 2); st = 1 + .55 * (1 - ro) * np.sin(rs[..., :1] * 7 + rs[..., 2:3] * 5); L += (dif * env(on, 1) + env(rs, ro) * st * (F0 + (np.maximum(1 - ro, F0) - F0) * (1 - nv) ** 5)) * ao; L += emi; d = 1 / np.maximum(zb, 1e-6); bg = {'studio': .30, 'night': .008, 'dusk': .05}[mood]; L = np.where(hit[..., None], L, bg); L = L * (2.51 * L + .03) / (L * (2.43 * L + .59) + .14) if mood != 'studio' else L / (1 + .25 * L); return np.clip(L, 0, 1) ** (1 / 2.2)
if __name__ == '__main__':
    K = dict(a.split('=', 1) for a in sys.argv[2:] if '=' in a); files = [a for a in sys.argv[2:] if '=' not in a]; b = K.get('boss', 'yantra'); W, H = (int(x) for x in K.get('size', '420x760').split('x')); ss = int(K.get('ss', 1)); C = {}; Image.MAX_IMAGE_PIXELS = None
    def tex(n, kind):
        if K.get('tex', '1') == '0' and n.startswith('body'): return None
        if (n, kind) not in C: p = f"{OUT}/{b}_{kind + n[4:] if n.startswith('body') else n + '_' + kind}.png"; C[n, kind] = np.asarray(Image.open(p)) if os.path.exists(p) else None
        return C[n, kind]
    def one(f, a):
        I = look(f, a, [float(x) for x in K.get('at', '0,1.8,0').split(',')], float(K.get('dist', 8)), float(K.get('lens', 50)), W * ss, H * ss, tex, float(K.get('el', 3)), K.get('mood', 'studio')); return I.reshape(H, ss, W, ss, 3).mean((1, 3))
    rows = [np.concatenate([one(f, float(a)) for a in K.get('az', '20,110,200').split(',')], 1) for f in files]; Image.fromarray((np.concatenate(rows, int(K.get('stack', 1))) * 255).astype(np.uint8)).save(sys.argv[1])
