"""Quick pictures of a mesh with embree: key light with shadow, sky with occlusion.    python look.py mesh.npz out.png "az:el:cx:cy:cz:width" ..."""
import sys, math, numpy as np
from embreex import rtcore_scene as rtcs
from embreex.mesh_construction import TriangleMesh
from embreex.rtcore import EmbreeDevice
from PIL import Image
class Scene:
    def __init__(s, V, Fa): s.dev = EmbreeDevice(); s.sc = rtcs.EmbreeScene(s.dev); s.V = np.asarray(V, np.float32); s.F = np.asarray(Fa, np.int32); s.m = TriangleMesh(s.sc, s.V, s.F)
    def hit(s, O, D, far=None):
        O = np.asarray(O, np.float32); D = np.asarray(D, np.float32); r = s.sc.run(O, D, output=True); return r['primID'], r['tfar'], r['u'], r['v']
    def block(s, O, D): return s.sc.run(np.asarray(O, np.float32), np.asarray(D, np.float32), query='OCCLUDED')
def shade(sc, N, C, az, el, c, width, size=(760, 860), light=(-.5, .62, .6), rough=None, em=None, spp=6, sun=(3.0, 2.7, 2.25), sky=(.50, .60, .78), fov=26, ss_=1):
    W, H = size[0] * ss_, size[1] * ss_; a, e = math.radians(az), math.radians(el); f = np.array([math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e)]); rt = np.array([math.cos(a), 0, -math.sin(a)]); up = np.cross(f, rt); dist = width / (2 * math.tan(math.radians(fov / 2))); eye = np.asarray(c, float) + f * dist; px = width / W
    y, x = np.mgrid[0:H, 0:W]; D = -f * dist + ((x.ravel() + .5 - W / 2) * px)[:, None] * rt + ((H / 2 - y.ravel() - .5) * px)[:, None] * up; D /= np.linalg.norm(D, axis=1, keepdims=True); O = np.broadcast_to(eye, D.shape); tri, t, u, v = sc.hit(O, D); ok = tri >= 0; im = np.empty((W * H, 3), np.float32); g = (y.ravel() / H)[:, None]; im[:] = np.array([.16, .17, .19]) * (1.25 - .6 * g)
    Fi = sc.F[tri[ok]]; b = np.stack([1 - u[ok] - v[ok], u[ok], v[ok]], 1)[..., None]; n = (N[Fi] * b).sum(1); n /= np.linalg.norm(n, axis=1, keepdims=True); P = O[ok] + D[ok] * t[ok][:, None]; al = (C[Fi] * b).sum(1) if C is not None else np.full((len(P), 3), .20); d = D[ok]; P = P + n * .012
    l = light[0] * rt + light[1] * np.array([0, 1, 0]) + light[2] * f; l = l / np.linalg.norm(l); nl = np.clip(n @ l, 0, 1); lit = nl > 0; sh = np.zeros(len(P)); sh[lit] = ~(np.asarray(sc.block(P[lit], np.broadcast_to(l, (lit.sum(), 3)))) >= 0) if lit.any() else 0
    rng = np.random.default_rng(0); ao = np.zeros(len(P))
    for i in range(spp): r = rng.normal(size=(len(P), 3)); r /= np.linalg.norm(r, axis=1, keepdims=True); r = r + n * 1.001; r /= np.linalg.norm(r, axis=1, keepdims=True); q = np.asarray(sc.block(P, r)) < 0; ao += q
    ao /= spp; h = l - d; h /= np.linalg.norm(h, axis=1, keepdims=True); ro = .7 if rough is None else (rough[Fi] * b[..., 0]).sum(1); pw = 2 / np.maximum(ro, .12) ** 4; sp = .04 * (pw + 2) / 8 * np.clip((n * h).sum(1), 0, 1) ** pw; fr = .04 + .5 * np.clip(1 + (n * d).sum(1), 0, 1) ** 5 * (1 - ro)
    col = al * ((nl * sh)[:, None] * np.array(sun) + (ao * (.55 + .45 * n[:, 1]))[:, None] * np.array(sky)) + np.clip(sp * nl * sh, 0, 4)[:, None] * np.array(sun) + (fr * ao)[:, None] * np.array(sky) * .8
    if em is not None: col = col + (em[Fi] * b).sum(1)
    im[ok] = col; im = im.reshape(H, W, 3); im = im * 1.05; im = (im * (2.51 * im + .03)) / (im * (2.43 * im + .59) + .14); im = (np.clip(im, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8); im = Image.fromarray(im); return im.resize(size, Image.BOX) if ss_ > 1 else im
def sheet(out, sc, N, C, views, **k):
    I = [shade(sc, N, C, v[0], v[1], v[2:5], v[5], **k) for v in views]; W = Image.new('RGB', (sum(i.width for i in I), I[0].height)); x = 0
    for i in I: W.paste(i, (x, 0)); x += i.width
    W.save(out)
if __name__ == '__main__':
    z = np.load(sys.argv[1]); sc = Scene(z['V'], z['F']); C = z['C'] if 'C' in z.files else None; views = [[float(x) for x in a.split(':')] for a in sys.argv[3:]]; sheet(sys.argv[2], sc, z['N'], C, views, rough=z['R'] if 'R' in z.files else None)
