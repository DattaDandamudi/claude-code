"""Contact sheets. python3 view.py Clip [Clip ...] [--n 8] [--t 0.1,0.2] [--views front,side] : skins the UAL mannequin and draws it with a small rasteriser, weapon and tip trail included.
Blender's Workbench needs a GPU context that this machine does not have; this is the same idea at a hundred times the speed."""
import os, sys, ctypes, subprocess, numpy as np
from PIL import Image, ImageDraw, ImageFont
from ual import *
TMP = os.environ.get('ANIM_SCRATCH', os.path.expanduser('~/.cache/vajra/anim')); os.makedirs(TMP + '/sheets', exist_ok=True); SO = TMP + '/raster.so'; SRC_C = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'raster.c')
if not os.path.exists(SO) or os.path.getmtime(SO) < os.path.getmtime(SRC_C): subprocess.check_call(['gcc', '-O3', '-march=native', '-shared', '-fPIC', SRC_C, '-o', SO, '-lm'])
L = ctypes.CDLL(SO); fp = np.ctypeslib.ndpointer('f4', flags='C'); L.tris.argtypes = [ctypes.c_int, fp, fp, fp, ctypes.c_int, ctypes.c_int, fp, fp, fp, ctypes.c_float, ctypes.c_int]
M = S.mesh(); SOCK = np.array([0, .085, .01])
def tube(path, rad, n=8):
    V, F = [], []
    for i, (p, r) in enumerate(zip(path, rad)):
        d = nrm(np.subtract(path[min(i + 1, len(path) - 1)], path[max(i - 1, 0)])); a = nrm(np.cross(d, [.3, .1, .9])); b = np.cross(d, a)
        V += [np.add(p, r * (a * np.cos(k * 2 * np.pi / n) + b * np.sin(k * 2 * np.pi / n))) for k in range(n)]
    for i in range(len(path) - 1):
        for k in range(n): a, b = i * n + k, i * n + (k + 1) % n; F += [[a, b, a + n], [b, b + n, a + n]]
    return np.array(V), np.array(F)
def weapon(kind='vajra'): # haft along +Y, grip at the origin
    parts = {'vajra': [([[0, -.2, 0], [0, .45, 0]], [.018, .018]), ([[0, .42, 0], [.09, .52, 0], [.09, .64, 0], [.02, .75, 0]], [.02, .026, .02, .004]), ([[0, .42, 0], [-.09, .52, 0], [-.09, .64, 0], [-.02, .75, 0]], [.02, .026, .02, .004])],
             'blade': [([[0, -.12, 0], [0, .1, 0]], [.015, .015]), ([[0, .1, 0], [0, .35, .03], [0, .6, .12], [0, .78, .26]], [.02, .032, .028, .004])],
             'gada': [([[0, -.3, 0], [0, .75, 0]], [.025, .025]), ([[0, .7, 0], [0, .78, 0], [0, .95, 0], [0, 1.03, 0]], [.05, .15, .15, .05])]}[kind]
    V, F, o = [], [], 0
    for p, r in parts: v, f = tube(p, r); V.append(v); F.append(f + o); o += len(v)
    return np.concatenate(V), np.concatenate(F)
def skin(D, P): # one frame
    A = q2m(D); t = P - np.einsum('jab,jb->ja', A, S.P); R = np.einsum('vk,vkab->vab', M['w'], A[M['j']]); T = np.einsum('vk,vka->va', M['w'], t[M['j']])
    return np.einsum('vab,vb->va', R, M['v']) + T, np.einsum('vab,vb->va', R, M['n'])
def sheet(name, D, P, times=None, n=8, views=('front', 'side'), wpn='vajra', size=(210, 270), out=None, dur=None, trail=True, scale=None, focus=None, tip=.7, left=False):
    F = len(D); dur = dur or (F - 1) / FPS; ts = np.linspace(0, dur, n) if times is None else np.asarray(times, float); fr = np.clip(np.round(ts * FPS).astype(int), 0, F - 1); ss = 2; w, h = size[0] * ss, size[1] * ss; h_ = jn('hand', 'L' if left else 'R'); hq = qmul(D[:, h_], S.Q[h_]); grip = P[:, h_] + rot(hq, SOCK); wq = qmul(hq, axq(X, 90)); tips = grip + rot(wq, np.array([0, tip, 0])); wv = weapon(wpn) if wpn else None
    lo, hi = P[fr].min((0, 1)), P[fr].max((0, 1)); c = (lo + hi) / 2 if focus is None else np.array(focus, float); c[1] = max(.55, c[1]) if focus is None else c[1]; ext = max(1.0, (hi - lo).max() / 2 + .25) if scale is None else scale; rows = []; font = ImageFont.load_default(size=13)
    for v in views:
        az, el = {'front': (25, 10), 'side': (-90, 6), 'left': (90, 6), 'back': (205, 12), 'top': (0, 75), 'face': (0, 6)}[v]; a, e = np.radians(az), np.radians(el); fwd = -np.array([np.sin(a) * np.cos(e), np.sin(e), np.cos(a) * np.cos(e)]); right = nrm(np.cross(fwd, Y)); up = np.cross(right, fwd); B = np.stack([right, up, -fwd]); k = min(w / 2 / (ext * w / h if w < h else ext), h / 2 / ext); tiles = []
        def proj(p): q = (np.asarray(p) - c) @ B.T; return np.stack([w / 2 + q[..., 0] * k, h / 2 - q[..., 1] * k, -q[..., 2]], -1).astype('f4')
        for i, f in enumerate(fr):
            img = np.zeros((h, w, 3), 'f4') + np.array([.17, .18, .2], 'f4'); zb = np.full((h, w), 1e9, 'f4')
            g = np.arange(-4, 4, .5); gx, gz = np.meshgrid(g, g); q0 = np.stack([gx, 0 * gx, gz], -1).reshape(-1, 1, 3); tri = (q0 + np.array([[0, 0, 0], [.5, 0, 0], [.5, 0, .5], [0, 0, 0], [.5, 0, .5], [0, 0, .5]])).reshape(-1, 3); ck = ((np.round(gx * 2) + np.round(gz * 2)) % 2).reshape(-1); col = np.repeat((np.where(ck[:, None] > 0, .30, .25) * np.ones(3)).astype('f4'), 2, 0); gt = proj(tri).reshape(-1, 9); L.tris(len(gt), gt.copy(), np.zeros_like(gt), np.ascontiguousarray(col, 'f4'), w, h, img, zb, np.zeros(3, 'f4'), 1, 1)
            V, N = skin(D[f], P[f]); tr = M['f']; col = np.where(M['m'][:, None] == 1, [[.85, .5, .16]], [[.72, .72, .74]]).astype('f4'); pts, nn, cc = [V[tr].reshape(-1, 3)], [N[tr].reshape(-1, 3)], [col]
            if wpn: wp = grip[f] + rot(wq[f], wv[0]); t = wp[wv[1]]; fn = np.repeat(nrm(np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]))[:, None], 3, 1); pts.append(t.reshape(-1, 3)); nn.append(fn.reshape(-1, 3)); cc.append(np.tile(np.array([[.3, .55, .95]], 'f4'), (len(t), 1)))
            pts, nn, cc = np.concatenate(pts), np.concatenate(nn), np.concatenate(cc); sh = pts.copy(); sh[:, 0] += sh[:, 1] * .25; sh[:, 2] -= sh[:, 1] * .25; sh[:, 1] = .004; q = proj(sh).reshape(-1, 9).copy(); L.tris(len(q), q, np.zeros_like(q), np.full((len(q), 3), .13, 'f4'), w, h, img, zb, np.zeros(3, 'f4'), 1, 1)
            q = proj(pts).reshape(-1, 9).copy(); ld = nrm(np.array([-.45, .7, .6])).astype('f4'); L.tris(len(q), q, (nn @ B.T).astype('f4').reshape(-1, 9).copy(), np.ascontiguousarray(cc, 'f4'), w, h, img, zb, ld, .38, 0)
            im = Image.fromarray((np.clip(img, 0, 1) ** .9 * 255).astype('u1')); dr = ImageDraw.Draw(im)
            if trail and wpn: tp = proj(tips)[:, :2]; [dr.line([tuple(tp[j]), tuple(tp[j + 1])], fill=(255, 90 + int(165 * j / F), 60) if j < f else (110, 90, 90), width=2) for j in range(F - 1)]
            im = im.resize(size, Image.LANCZOS); dr = ImageDraw.Draw(im); dr.text((4, 2), f'{name if i == 0 else ""} {fr[i] / FPS:.2f}', fill=(255, 255, 255), font=font); tiles.append(np.asarray(im))
        rows.append(np.concatenate(tiles, 1))
    out = out or f'{TMP}/sheets/{name}.png'; Image.fromarray(np.concatenate(rows, 0)).save(out); return out
if __name__ == '__main__':
    import argparse; a = argparse.ArgumentParser(); a.add_argument('clips', nargs='+'); a.add_argument('--n', type=int, default=8); a.add_argument('--t'); a.add_argument('--views', default='front,side'); a.add_argument('--w', default='vajra'); a = a.parse_args()
    for c in a.clips:
        d = S.dur(c); q, h, r = S.sample(c, np.arange(int(round(d * FPS)) + 1) / FPS); D, P = S.fk(q, h, r); print(sheet(c, D, P, n=a.n, views=a.views.split(','), wpn=None if a.w == 'none' else a.w, times=[float(x) for x in a.t.split(',')] if a.t else None))
