"""Eye and gullet textures.    python eyes.py"""
import os, math, numpy as np
from PIL import Image
from clay import ss, fbm_arr
import form as fm
OUT = fm.OUT; F4 = np.float32
enc = lambda c: (np.clip(c, 0, 1) ** (1 / 2.2) * 255 + .5).astype(np.uint8)
def eye(n=1024):
    y, x = np.mgrid[0:n, 0:n]; x = ((x + .5) / n - .5) / .36; y = (.5 - (y + .5) / n) / .36; r = np.hypot(x, y).ravel().astype(F4); t = np.arctan2(y, x).ravel(); X, Y = x.ravel().astype(F4), y.ravel().astype(F4); P = lambda a, b: np.stack([np.cos(t) * a, np.sin(t) * a, r * b], 1).astype(F4); c = lambda *q: np.array(q, F4)[None]; mix = lambda a, b, k: a + (b - a) * k[:, None]
    wob = fbm_arr(P(3, 1.5), 1., 4, 3); fib = fbm_arr(P(26, 2.2), 1., 4, 1) * .5 + .5; fib2 = 1 - np.abs(fbm_arr(P(44, 3.5), 1., 3, 2)); ring = np.sin((r + .02 * wob) * 46) * .5 + .5; q = np.clip(r, 0, 1)
    C = mix(np.broadcast_to(c(.62, .36, .055), (len(r), 3)), np.broadcast_to(c(.50, .17, .018), (len(r), 3)), ss(.25, .72, q + .10 * wob)); C = mix(C, np.broadcast_to(c(.16, .040, .010), C.shape), ss(.66, .96, q + .05 * wob)); C = mix(C, np.broadcast_to(c(.78, .60, .17), C.shape), np.exp(-((np.hypot(X * 2.3, Y) - .44 - .05 * wob) / .15) ** 2) * .6)
    C = C * (.36 + .95 * fib ** 1.5 + .40 * ss(.86, .99, fib2))[:, None]; C = C * (.86 + .20 * ring * ss(.3, .7, q))[:, None]; fl = ss(.66, .78, fbm_arr(np.stack([X, Y, X * 0], 1).astype(F4), 7., 4, 4) * .5 + .5); C = mix(C, np.broadcast_to(c(.10, .035, .010), C.shape), fl * .75)
    w = .085 * np.sqrt(np.clip(1 - (Y / .86) ** 2, 0, 1)) * (1 + .22 * fbm_arr(np.stack([Y * 7, X * 0, X * 0 + np.sign(X)], 1).astype(F4), 1., 3, 5)); d = np.abs(X) - w; pu = ss(.016, -.006, d) * (np.abs(Y) < .87); C = mix(C, C * .25, np.exp(-np.clip(d, 0, 9) / .05) * .7 * (np.abs(Y) < .95)); C = mix(C, np.broadcast_to(c(.004, .003, .003), C.shape), pu)
    sc = np.broadcast_to(c(.115, .070, .042), C.shape) * (.6 + .8 * fbm_arr(P(5, 4), 1., 4, 6)[:, None].clip(-.4, 1)); ve = 1 - np.abs(fbm_arr(P(6, 3), 1., 4, 7)); sc = mix(sc, np.broadcast_to(c(.16, .020, .012), C.shape), ss(.88, .98, ve) * .8); sc = sc * (.25 + .75 * ss(1., 1.16, r))[:, None]; lim = ss(.93, 1.02, r + .02 * wob); C = mix(C, C * .18, ss(.84, .96, r) * (1 - lim)); C = mix(C, sc, lim); Image.fromarray(enc(C).reshape(n, n, 3)).save(f'{OUT}/eye_col.png')
    h = (fib - .5) * .05 + .03 * fib2 + .02 * ring; h = np.where(r < .98, h, 0).reshape(n, n); gx = np.gradient(h, axis=1) * n * .05; gy = np.gradient(h, axis=0) * n * .05; flat = (1 - pu.reshape(n, n)); gx = gx * flat; gy = gy * flat; N = np.stack([-gx, -gy, np.ones_like(h)], -1); N /= np.linalg.norm(N, axis=-1, keepdims=True); Image.fromarray(((N * .5 + .5) * 255 + .5).astype(np.uint8)).save(f'{OUT}/eye_nrm.png')
    E = C * np.where(r < .97, 1 - .9 * pu, 0)[:, None]; Image.fromarray(enc(E).reshape(n, n, 3)).resize((512, 512), Image.BOX).save(f'{OUT}/eye_emi.png')
def throat(w=512, h=1024):
    v, u = np.mgrid[0:h, 0:w]; u = (u.ravel() + .5) / w; v = (v.ravel() + .5) / h
    def n(f, along, o, s, ridged=False):
        g = lambda vv: fbm_arr(np.stack([np.cos(2 * math.pi * u) * f, np.sin(2 * math.pi * u) * f, vv * along], 1).astype(F4), 1., o, s); k = ss(.0, 1, v); a = g(v) * 1.; b = g(v - 1.); r = a * (1 - k) + b * k; return r / np.sqrt((1 - k) ** 2 + k ** 2)
    wa = n(1.1, 3, 3, 11) * .5; f = lambda fr, al, o, s: n(fr + 0, al, o, s); st = 1 - np.abs(f(2.6, 5., 4, 12) + wa * .3); ca = 1 - np.abs(f(4.2, 13., 3, 13) + wa * .25); foam = f(7., 26., 4, 14) * .5 + .5; I = .20 + .55 * ss(.72, .98, st) + .85 * ss(.80, .99, ca) * (.5 + .5 * foam) + .35 * ss(.62, .85, foam); I = I * (.6 + .5 * (f(.9, 2.2, 2, 15) + .5).clip(0, 1.4)); c = np.stack([I ** 2.4 * .34, I ** 1.15 * .72, I ** 1.05 * .66], 1); Image.fromarray(enc(c * .78).reshape(h, w, 3)).save(f'{OUT}/throat_emi.png')
if __name__ == '__main__': eye(); throat()
