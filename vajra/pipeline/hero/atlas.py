"""UV packing, texel gathering and noise shared by textures.py and vajra.py."""
import numpy as np; from hn import *; from PIL import Image; from scipy.ndimage import gaussian_filter, map_coordinates
nz = lambda a: a / (np.linalg.norm(a, axis=-1, keepdims=True) + 1e-12)
def sstep(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def lin(*c): return np.array([(x / 255 / 12.92 if x / 255 <= .04045 else ((x / 255 + .055) / 1.055) ** 2.4) for x in c], 'f4')
def srgb8(x): x = np.clip(x, 0, 1); return (np.where(x <= .0031308, x * 12.92, 1.055 * np.power(np.maximum(x, 1e-8), 1 / 2.4) - .055) * 255 + .5).astype('u1')
def unsrgb(a): a = a.astype('f4') / 255; return np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
def mixc(a, b, t): t = np.asarray(t)[:, None]; return np.asarray(a) * (1 - t) + np.asarray(b) * t
u8 = lambda x: (np.clip(x, 0, 1) * 255 + .5).astype('u1')
def pack(boxes, W, H, pad): # skyline packing of (w,h); returns x,y,rot or None
    order = sorted(range(len(boxes)), key=lambda i: -max(boxes[i])); sky = [(0, 0, W)]; out = [None] * len(boxes)
    for i in order:
        best = None
        for rot in (0, 1):
            w, h = boxes[i][::-1] if rot else boxes[i]; w += pad * 2; h += pad * 2
            for k in range(len(sky)):
                x = sky[k][0]
                if x + w > W: break
                y = 0; j = k; rem = w
                while rem > 0: y = max(y, sky[j][1]); rem -= sky[j][2] - (0 if j > k else 0); j += 1
                if y + h <= H and (best is None or (y + h, x) < best[0]): best = ((y + h, x), x, y, w, h, rot)
        if best is None: return None
        _, x, y, w, h, rot = best; out[i] = (x + pad, y + pad, rot); new = []; x1 = x + w
        for sx, sy, sw in sky:
            e = sx + sw
            if e <= x or sx >= x1: new.append((sx, sy, sw)); continue
            if sx < x: new.append((sx, sy, x - sx))
            if e > x1: new.append((x1, sy, e - x1))
        new.append((x, y + h, w)); new.sort(); m = [new[0]]
        for s in new[1:]:
            if s[1] == m[-1][1]: m[-1] = (m[-1][0], s[1], m[-1][2] + s[2])
            else: m.append(s)
        sky = m
    return out
def layout(parts, W, H=None, dens=None, pad=5): # packs every chart; sets p.atlas (uv 0..1) and p.px (texels per metre per vertex)
    H = H or W; keys = []; boxes = []; dens = dens or (lambda p, c: p.dens)
    for p in parts:
        for c in np.unique(p.chart): k = p.chart == c; lo = p.UV[k].min(0); sz = np.maximum(np.ptp(p.UV[k], axis=0), 1e-4); keys.append((p, c, k, lo, sz, dens(p, c))); boxes.append(sz * keys[-1][5])
    a, b = 50., 200000.
    for _ in range(26):
        m = (a * b) ** .5; r = pack([(x * m, y * m) for x, y in boxes], W, H, pad)
        if r: a = m; best = r
        else: b = m
    for p in parts: p.atlas = np.zeros((len(p.V), 2)); p.ext = np.zeros((len(p.V), 2)); p.px = np.zeros(len(p.V)); p.rnd = np.zeros(len(p.V)); p.lo = np.zeros((len(p.V), 2))
    g = np.random.default_rng(2)
    for (p, c, k, lo, sz, d), (x, y, rot) in zip(keys, best):
        q = (p.UV[k] - lo) * a * d; q = np.stack([q[:, 1], sz[0] * a * d - q[:, 0]], 1) if rot else q; p.atlas[k] = (q + [x, y]) / [W, H]; p.ext[k] = sz; p.px[k] = a * d; p.rnd[k] = g.random(); p.lo[k] = lo
    print('atlas', W, 'texels/m', round(a), 'charts', len(keys), 'fill', round(sum(x * y for x, y in boxes) * a * a / W / H, 2)); return a
# ---------------------------------------------------------------- noise
_g = np.random.default_rng(99); _w = _g.normal(0, 1, (1024, 1024)).astype('f4'); _T = {}
def tile(s): # unit-variance periodic noise, feature size s texels of 1024
    if s not in _T: t = gaussian_filter(_w, s, mode='wrap'); _T[s] = (t - t.mean()) / t.std()
    return _T[s]
def samp(T, x, y): # wrapped bilinear, x y in texels
    H, W = T.shape[:2]; xi = np.floor(x); yi = np.floor(y); fx = (x - xi).astype('f4'); fy = (y - yi).astype('f4'); i = xi.astype('i8') % W; j = yi.astype('i8') % H; i1 = (i + 1) % W; j1 = (j + 1) % H
    if T.ndim == 3: fx, fy = fx[:, None], fy[:, None]
    return (T[j, i] * (1 - fx) + T[j, i1] * fx) * (1 - fy) + (T[j1, i] * (1 - fx) + T[j1, i1] * fx) * fy
def n2(x, y, size, seed=0, ani=1.): # noise with features about `size` metres
    k = 3. / size; return samp(tile(3.), x * k + seed * 137.3, y * k * ani + seed * 71.7)
def fbm(x, y, size, seed=0, o=3): return sum(n2(x, y, size / 2 ** i, seed + i * 7) * .6 ** i for i in range(o)) / 1.35
def n3(P, N, size, seed=0): # triplanar, seamless across charts
    w = np.abs(N) ** 3 + 1e-4; w /= w.sum(1)[:, None]; return n2(P[:, 1], P[:, 2], size, seed) * w[:, 0] + n2(P[:, 0], P[:, 2], size, seed + 3) * w[:, 1] + n2(P[:, 0], P[:, 1], size, seed + 5) * w[:, 2]
def fbm3(P, N, size, seed=0, o=3): return sum(n3(P, N, size / 2 ** i, seed + i * 7) * .6 ** i for i in range(o)) / 1.35
def worley(x, y, size, seed=0, k=128): # periodic cellular noise: returns F1, F2-F1 in cell units
    key = ('w', seed)
    if key not in _T:
        from scipy.spatial import cKDTree; g = np.random.default_rng(seed + 40); p = g.random((k * k // 16, 2)) * 64; t = cKDTree(p % 64, boxsize=64); q = np.stack(np.meshgrid(np.arange(1024) / 16, np.arange(1024) / 16), -1).reshape(-1, 2); d, _ = t.query(q, 2); _T[key] = np.stack([d[:, 0], d[:, 1] - d[:, 0]], 1).reshape(1024, 1024, 2).astype('f4')
    r = samp(_T[key], x / size * 16, y / size * 16); return r[:, 0], r[:, 1]
class Atlas:
    """Collects painted texels. paint(part, px) -> dict(alb, rough, metal, h, n)   h is height in metres, n an optional world normal."""
    def __init__(s, parts, W, scene=None, aospp=40, aodist=.10, ssao=4):
        s.W = W; s.parts = parts; s.uv = []; C = {k: [] for k in ('P', 'N', 'UV', 'ext', 'px', 'rnd', 'T', 'col')}; s.own = []
        for i, p in enumerate(parts):
            t = tris(p.F)[0]; n = p.meta.get('n'); n = vnormals(p.V, t) if n is None else n; p.meta['n'] = n; p.T = tangents(p.V, n, p.atlas, t); s.uv.append(p.atlas[t]); s.own.append(np.full(len(t), i))
        s.tri, s.bc, _ = raster(np.concatenate(s.uv), W, W, 6.); s.tid = np.concatenate([np.arange(len(u)) for u in s.uv]); s.own = np.concatenate(s.own); s.off = np.cumsum([0] + [len(u) for u in s.uv]); N = W * W
        s.alb = np.zeros((N, 3), 'f4'); s.rough = np.full(N, .7, 'f4'); s.metal = np.zeros(N, 'f4'); s.h = np.zeros(N, 'f4'); s.nt = np.zeros((N, 3), 'f4'); s.nt[:, 2] = 1; s.ao = np.ones(N, 'f4'); s.a = np.ones(N, 'f4'); s.pxm = np.ones(N, 'f4')
        if scene is not None: # ambient occlusion at a quarter of the size
            w = W // ssao; t, b, _ = raster(np.concatenate(s.uv), w, w, 4.); k = t >= 0; A = lambda f: np.concatenate([f(p)[tris(p.F)[0]] for p in parts]); P = lerp_tri(t[k], b[k], A(lambda p: p.V)); Nn = nz(lerp_tri(t[k], b[k], A(lambda p: p.meta['n']))); a = scene.ao(P + Nn * .0006, Nn, aospp, 2e-4, aodist); im = np.full(w * w, np.nan, 'f4'); im[k] = a; im = im.reshape(w, w); m = np.isfinite(im); g = gaussian_filter(np.where(m, im, 0), .7) / np.maximum(gaussian_filter(m.astype('f4'), .7), 1e-3); s.ao = np.asarray(Image.fromarray(g).resize((W, W), Image.BICUBIC)).reshape(-1).copy()
    def texels(s, i): # context for one part
        k = np.nonzero((s.tri >= 0) & (s.own[np.maximum(s.tri, 0)] == i))[0]; return k
    def paint(s, fn, only=None):
        ow = np.where(s.tri >= 0, s.own[np.maximum(s.tri, 0)], -1).astype('i2'); order = np.argsort(ow, kind='stable'); cnt = np.searchsorted(ow[order], np.arange(len(s.parts) + 1))
        for i, p, k in [(i, p, order[a:min(a + 1200000, cnt[i + 1])]) for i, p in enumerate(s.parts) for a in range(cnt[i], cnt[i + 1], 1200000)]: # painters look at one texel at a time, so big parts go in slices to keep memory low
            t = s.tri[k] - s.off[i]; b = s.bc[k]; T = tris(p.F)[0]; g = lambda A: lerp_tri(t, b, A[T] if A.ndim > 1 else A[T][..., None])
            c = dict(k=k, P=g(p.V), N=nz(g(p.meta['n'])), ext=g(p.ext), ao=s.ao[k], rnd=p.rnd[T[t, 0]], ppm=p.px[T[t, 0]], g=g, p=p); uv = g(p.UV - p.lo); c['u'], c['v'] = uv[:, 0], uv[:, 1]; c['un'], c['vn'] = c['u'] / c['ext'][:, 0], c['v'] / c['ext'][:, 1]; o = fn(p, c); s.alb[k] = o['alb']; s.pxm[k] = c['ppm']
            for q in ('rough', 'metal', 'h', 'a', 'ao'):
                if q in o: getattr(s, q)[k] = o[q]
            if 'n' in o: n, tt = c['N'], g(p.T); w = np.sign(tt[:, 3:]); tx = nz(tt[:, :3] - n * (tt[:, :3] * n).sum(1)[:, None]); by = np.cross(n, tx) * w; q = nz(o['n']); s.nt[k] = np.stack([(q * tx).sum(1), (q * by).sum(1), np.maximum(.15, (q * n).sum(1))], 1)
    def finish(s, hscale=1., clampn=1.6): # height -> slopes, added to the baked normal
        W = s.W; h = s.h.reshape(W, W); own = np.where(s.tri >= 0, s.own[np.maximum(s.tri, 0)], -1).reshape(W, W); px = s.pxm.reshape(W, W)
        def d(ax): a = np.roll(h, -1, ax); b = np.roll(h, 1, ax); oa = np.roll(own, -1, ax) == own; ob = np.roll(own, 1, ax) == own; return (np.where(oa, a - h, 0) + np.where(ob, h - b, 0)) / np.maximum(1, oa.astype('f4') + ob)
        sx = np.clip(-d(1) * px * hscale, -clampn, clampn).reshape(-1); sy = np.clip(d(0) * px * hscale, -clampn, clampn).reshape(-1); n = s.nt; z = np.maximum(n[:, 2], .15); n = nz(np.stack([n[:, 0] / z + sx, n[:, 1] / z + sy, np.ones(len(z), 'f4')], 1)); ok = s.tri >= 0
        fill = ~ok; m = ok.reshape(W, W); al = s.alb.reshape(W, W, 3)
        if fill.any(): w = gaussian_filter(m.astype('f4'), 12); mean = s.alb[ok].mean(0); g = np.stack([gaussian_filter(np.where(m, al[..., j], 0), 12) for j in range(3)], -1) / np.maximum(w, 1e-3)[..., None]; al = np.where(m[..., None], al, np.where(w[..., None] > 2e-3, g, mean)); n[fill] = [0, 0, 1]; s.rough[fill] = s.rough[ok].mean(); s.metal[fill] = 0; s.ao[fill] = 1
        return al, (n * .5 + .5).reshape(W, W, 3), s.ao.reshape(W, W), s.rough.reshape(W, W), s.metal.reshape(W, W)
def save(name, al, n, ao, ro, me, a=None, size=None):
    os.makedirs(S + '/tex', exist_ok=True); c = srgb8(al); c = c if a is None else np.dstack([c, u8(a)]); ims = {'col': c, 'nrm': u8(n), 'orm': np.dstack([u8(ao), u8(ro), u8(me)])}
    for k, v in ims.items():
        im = Image.fromarray(v); im = im if size is None or size.get(k, v.shape[0]) == v.shape[0] else im.resize((size[k],) * 2, Image.LANCZOS); im.save(f'{S}/tex/{name}_{k}.png', compress_level=1)
