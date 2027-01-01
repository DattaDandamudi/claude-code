"""Quick look: hillshade map and ray marched views. python3 peek.py out_prefix [views...]"""
import ctypes, os, sys
import numpy as np
from PIL import Image
import design as D
_lib = D._lib; fp = D.fp; F, I = ctypes.c_float, ctypes.c_int
_lib.preview.argtypes = [fp, I, I, F, F, F, fp, I, I, F, F, F, fp, fp, I, I, np.ctypeslib.ndpointer(np.uint8)]
VIEWS = {'ashram': (0, 1.7, 34, 0, 60, -560, 50), 'ashramwide': (10, 14, 60, 0, 60, -560, 60), 'west': (0, 1.7, 20, -400, 20, 95, 60), 'bed': (4, -.5, -70, -30, 20, -560, 60), 'temple': (0, 14, -300, 0, 110, -700, 60), 'stairs': (14, 19, -396, 0, 70, -560, 65), 'summitN': (0, 62, -528, 0, 150, -780, 75),
         'summitS': (0, 63, -590, 0, 20, -200, 65), 'summitE': (-10, 62, -560, 400, 62, -560, 60), 'aerial': (430, 330, 330, -30, 20, -420, 55), 'aerialW': (-560, 260, -120, 60, 60, -560, 55), 'top': (0, 900, -500, 0, 0, -501, 75)}
def view(core, cx0, cz0, cdx, far, fx0, fz0, fdx, name, out, W=960, Hh=540, sun=(-.94, .21, .27)):
    img = np.zeros((Hh, W, 3), np.uint8); s = np.array(sun, np.float32); s /= np.linalg.norm(s)
    _lib.preview(D.f32(core), core.shape[1], core.shape[0], cx0, cz0, cdx, D.f32(far), far.shape[1], far.shape[0], fx0, fz0, fdx, np.array(VIEWS[name], np.float32), s, W, Hh, img); Image.fromarray(img).save(out)
def shade(h, dx, out, scale=1):
    gz, gx = np.gradient(h, dx); n = 1 / np.sqrt(1 + gx * gx + gz * gz); s = np.clip((.55 * gx + .35 * -gz + .75) * n, 0, 1); e = np.clip((h - h.min()) / (h.max() - h.min() + 1e-6), 0, 1)
    rgb = np.stack([s * (.75 + .25 * e), s * (.70 + .3 * e), s * (.62 + .38 * e)], -1); im = Image.fromarray((255 * np.clip(rgb, 0, 1)).astype(np.uint8)); im = im.resize((int(im.width * scale), int(im.height * scale)), Image.LANCZOS); im.save(out)
