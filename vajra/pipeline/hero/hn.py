"""Python face of native.c plus the mesh utilities every step uses. Blender's Python and the system Python can both load it."""
import ctypes as C, os, subprocess, numpy as np
from cfg import *
NTH = int(os.environ.get('HERO_THREADS', '3')); _src = os.path.join(HERE, 'native.c'); _so = os.path.join(S, 'native.so')
if not os.path.exists(_so) or os.path.getmtime(_so) < os.path.getmtime(_src): subprocess.run(['gcc', '-O3', '-march=native', '-ffast-math', '-fopenmp', '-shared', '-fPIC', _src, '-o', _so, '-lm'], check=True, stderr=subprocess.DEVNULL)
L = C.CDLL(_so); L.sc_new.restype = C.c_void_p
def _p(a): return a.ctypes.data_as(C.c_void_p)
def F4(a): return np.ascontiguousarray(a, 'f4')
def I4(a): return np.ascontiguousarray(a, 'i4')
class Scene:
    def __init__(s, V, F):
        s.V = F4(V); s.F = I4(F); s.h = C.c_void_p(L.sc_new(_p(s.V), _p(s.F), len(s.F))); s.keep = []
    def __del__(s):
        try: L.sc_free(s.h)
        except Exception: pass
    def ray(s, O, D, tmin=0., tmax=1e9):
        O = F4(O); D = F4(np.broadcast_to(D, O.shape)); n = len(O); t = np.empty(n, 'f4'); k = np.empty(n, 'i4'); uv = np.empty((n, 2), 'f4'); L.sc_ray(s.h, _p(O), _p(D), n, C.c_float(tmin), C.c_float(tmax), _p(t), _p(k), _p(uv), NTH); return t, k, uv
    def ao(s, P, N, spp=64, bias=5e-4, dist=.25): P = F4(P); N = F4(N); o = np.empty(len(P), 'f4'); L.sc_ao(s.h, _p(P), _p(N), len(P), spp, C.c_float(bias), C.c_float(dist), _p(o), NTH); return o
    def near(s, P, maxd=10.): P = F4(P); n = len(P); Q = np.empty((n, 3), 'f4'); k = np.empty(n, 'i4'); uv = np.empty((n, 2), 'f4'); d = np.empty(n, 'f4'); L.sc_near(s.h, _p(P), n, C.c_float(maxd), _p(Q), _p(k), _p(uv), _p(d), NTH); return Q, k, uv, d
    def bary(s, k, uv, A): # interpolate vertex attribute
        f = s.F[k]; w = np.stack([1 - uv[:, 0] - uv[:, 1], uv[:, 0], uv[:, 1]], 1); return np.einsum('ij,ij...->i...', w, A[f])
    def signed(s, P, N): # signed distance to a smooth-normal surface, positive outside; also closest point and normal
        Q, k, uv, d = s.near(P); n = s.bary(k, uv, N); n /= np.linalg.norm(n, axis=1)[:, None] + 1e-12; sd = np.where(((P - Q) * n).sum(1) < 0, -d, d); return sd, Q, n, k, uv
def raster(uv, W, H=None, pad=2.5): # uv (nt,3,2) v down
    H = H or W; uv = F4(uv); t = np.empty(W * H, 'i4'); b = np.empty((W * H, 3), 'f4'); d = np.empty(W * H, 'f4'); L.raster_uv(_p(uv), len(uv), W, H, C.c_float(pad), _p(t), _p(b), _p(d)); return t, b, d.reshape(H, W)
def lerp_tri(t, b, A): # A (nt,3,c)
    A = F4(A); t = I4(t); b = F4(b); c = A.shape[2]; o = np.empty((len(t), c), 'f4'); L.interp(_p(t), _p(b), C.c_long(len(t)), _p(A), c, _p(o)); return o
# ---------------------------------------------------------------- meshes
def tris(F): # quads (tris repeat the last index)
    F = np.asarray(F); a = F[:, [0, 1, 2]]; b = F[:, [0, 2, 3]]; T = np.concatenate([a, b]); k = np.concatenate([np.arange(len(F))] * 2); ok = (T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2]); o = np.argsort(k[ok], kind='stable'); return T[ok][o], k[ok][o]
def vnormals(V, T):
    a = V[T[:, 1]] - V[T[:, 0]]; b = V[T[:, 2]] - V[T[:, 0]]; c = V[T[:, 2]] - V[T[:, 1]]; n = np.cross(a, b); ln = lambda x: x / (np.linalg.norm(x, axis=1)[:, None] + 1e-20); a, b, c = ln(a), ln(b), ln(c); ang = np.stack([np.arccos(np.clip((a * b).sum(1), -1, 1)), np.arccos(np.clip((-a * c).sum(1), -1, 1)), np.arccos(np.clip((b * c).sum(1), -1, 1))], 1); nn = ln(n); N = np.zeros_like(V)
    for j in range(3): np.add.at(N, T[:, j], nn * ang[:, j:j + 1])
    return ln(N)
def unweld(V, F, UV): # per-corner uv quads -> split verts. returns V,F,UV per vertex and source index
    key = np.round(np.concatenate([F.reshape(-1, 1).astype('f8'), np.asarray(UV, 'f8').reshape(-1, 2) * 65536], 1)).astype('i8'); _, ix, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); src = F.reshape(-1)[ix]; return V[src], inv.reshape(F.shape), UV.reshape(-1, 2)[ix], src
def tangents(V, N, UV, T): # v down; tangent along +u, sign so that bitangent = cross(n,t)*w points along +v UP (three/glTF: green up)
    e1 = V[T[:, 1]] - V[T[:, 0]]; e2 = V[T[:, 2]] - V[T[:, 0]]; u1 = UV[T[:, 1]] - UV[T[:, 0]]; u2 = UV[T[:, 2]] - UV[T[:, 0]]; v1 = -u1[:, 1]; v2 = -u2[:, 1]; r = u1[:, 0] * v2 - u2[:, 0] * v1; r = np.where(np.abs(r) < 1e-20, 1e-20, r)[:, None]
    t = (e1 * v2[:, None] - e2 * v1[:, None]) / r; b = (e2 * u1[:, :1] - e1 * u2[:, :1]) / r; A = np.zeros_like(V); B = np.zeros_like(V); ar = np.linalg.norm(np.cross(e1, e2), axis=1)[:, None]; nz = lambda x: x / (np.linalg.norm(x, axis=1)[:, None] + 1e-20)
    for j in range(3): np.add.at(A, T[:, j], nz(t) * ar); np.add.at(B, T[:, j], nz(b) * ar)
    A = nz(A - N * (A * N).sum(1)[:, None]); w = np.where((np.cross(N, A) * B).sum(1) < 0, -1., 1.); return np.concatenate([A, w[:, None]], 1)
def smooth(V, T, it=1, lam=.5, mask=None): # umbrella smoothing
    import scipy.sparse as sp; n = len(V); i = T[:, [0, 1, 2, 1, 2, 0]].reshape(-1); j = T[:, [1, 2, 0, 0, 1, 2]].reshape(-1); A = sp.coo_matrix((np.ones(len(i)), (i, j)), (n, n)).tocsr(); A.data[:] = 1; A = sp.diags(1 / np.maximum(1, np.asarray(A.sum(1)).ravel())) @ A
    for _ in range(it): D = A @ V - V; V = V + D * (lam if mask is None else lam * mask[:, None])
    return V
def cloth(sc, N, X, w, E, L0, comp, rest, frames=60, sub=12, iters=4, grav=9.81, damp=2., thick=.006, fric=.3, selfr=0., wind=(0, 0, 0), target=None, tk=None):
    """XPBD cloth against body scene sc with smooth vertex normals N. comp < 0: edge only resists stretch. rest: positions used only to exclude neighbours from self contact (flat layout), unless target/tk pull towards it."""
    X = F4(X).copy(); n = len(X); tk = np.zeros(n, 'f4') if tk is None else F4(tk); N = F4(N); w = F4(w); E = I4(E); L0 = F4(L0); comp = F4(comp); T = F4(rest if target is None else target); wind = F4(wind)
    L.cloth(sc.h, _p(N), n, _p(X), _p(w), len(E), _p(E), _p(L0), _p(comp), frames, sub, iters, *[C.c_float(a) for a in (grav, damp, thick, fric, selfr)], _p(wind), _p(T), _p(tk)); return X.astype('f8')
# ---------------------------------------------------------------- preview
ENV = [.34, .42, .60, .42, .40, .40, .16, .13, .11, .3, -.9, .45, .5, 24, .055, .058, .065]
SUN = [[.55, -.75, .55, 3.0, 2.55, 2.0, .05], [-.9, -.2, .25, .45, .55, .8, .25], [.1, 1., .45, 1.1, 1.15, 1.35, .1]]
def tonemap(x): # soft filmic
    x = np.maximum(0, x) * .8; y = (x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14); return np.clip(y, 0, 1) ** (1 / 2.2)
def preview(parts, cam, out, size=(560, 760), spp=4, nao=6, lights=SUN, env=ENV, grid=None):
    """parts: dicts v, f (tris), uv?, n?, mat {base, rough, metal, cut, sss, two, nscale, col, nrm, orm (HxWx4 u8)}. cam: [ex,ey,ez,tx,ty,tz,fov] or list of them (tiled)."""
    from PIL import Image; Vs, Fs, Ns, UVs, Ts, Ms, mats, o = [], [], [], [], [], [], [], 0
    for p in parts:
        v = np.asarray(p['v'], 'f4'); f = np.asarray(p['f']); n = p.get('n'); n = vnormals(v.astype('f8'), f) if n is None else n; uv = p.get('uv'); uv = np.zeros((len(v), 2)) if uv is None else uv; Vs.append(v); Fs.append(f + o); Ns.append(n); UVs.append(uv); m = p.get('mat', {}); Ts.append(tangents(v.astype('f8'), n, uv, f) if m.get('nrm') is not None else np.zeros((len(v), 4))); Ms.append(np.full(len(f), len(mats))); mats.append(m); o += len(v)
    sc = Scene(np.concatenate(Vs), np.concatenate(Fs)); N, U, T, M = F4(np.concatenate(Ns)), F4(np.concatenate(UVs)), F4(np.concatenate(Ts)), I4(np.concatenate(Ms)); L.sc_shade(sc.h, _p(N), _p(U), _p(T), _p(M), len(mats)); keep = []
    for i, m in enumerate(mats):
        b = F4(list(m.get('base', (.6, .6, .6))) + [1]); L.sc_mat(sc.h, i, _p(b), *[C.c_float(m.get(k, d)) for k, d in (('rough', .6), ('metal', 0), ('cut', 0), ('sss', 0))], int(m.get('two', 0)), C.c_float(m.get('nscale', 1)), 0)
        for s_, k in enumerate(('col', 'nrm', 'orm')):
            t = m.get(k)
            if t is not None: t = np.ascontiguousarray(t if t.shape[2] == 4 else np.dstack([t, np.full(t.shape[:2], 255, 'u1')]), 'u1'); keep.append(t); L.sc_tex(sc.h, i, s_, t.shape[1], t.shape[0], _p(t))
    cams = cam if isinstance(cam[0], (list, tuple)) else [cam]; W, H = size; ims = []; lt = F4(lights); ev = F4(env)
    for c in cams: r = np.empty((H, W, 4), 'f4'); L.render(sc.h, _p(F4(c)), W, H, spp, nao, _p(lt), len(lt), _p(ev), _p(r), NTH); ims.append((tonemap(r[:, :, :3]) * 255).astype('u1'))
    k = grid or len(ims); rows = [np.concatenate(ims[i:i + k], 1) for i in range(0, len(ims), k)]; w = max(r.shape[1] for r in rows); rows = [np.pad(r, ((0, 0), (0, w - r.shape[1]), (0, 0))) for r in rows]; Image.fromarray(np.concatenate(rows)).save(out); return out
def png(path, mode='RGBA'):
    from PIL import Image; return np.array(Image.open(path).convert(mode))
