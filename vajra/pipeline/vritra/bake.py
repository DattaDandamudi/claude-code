"""Texture set of the head: rays from the game mesh to the sculpt, scans and weathering painted per texel.    python bake.py [size]
Writes head_{col,nrm,arm,emi}.png. arm: occlusion, roughness, height ((h + .15) * 2, metres). Normals follow three.js' derivative frame (T = grad u, B = grad v)."""
import os, sys, math, time, numpy as np
from numba import njit, prange
from scipy.ndimage import gaussian_filter
from PIL import Image
from clay import ss, fbm_arr
from skin import crack3, tri, slab_read, hide_uv, sample, adj, girth
from form import jaw_shut, EYE, ry
import form as fm, hide as hd, parts as pt
from look import Scene
OUT = fm.OUT; T0 = time.time(); F4 = np.float32
def log(*a): print(f'{time.time() - T0:6.1f}', *a, flush=True)


@njit(cache=True)
def raster(U, F, S, T, B):
    for t in range(len(F)):
        ax, ay, bx, by, cx, cy = U[F[t, 0], 0] * S - .5, U[F[t, 0], 1] * S - .5, U[F[t, 1], 0] * S - .5, U[F[t, 1], 1] * S - .5, U[F[t, 2], 0] * S - .5, U[F[t, 2], 1] * S - .5; d = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
        if abs(d) < 1e-9: continue
        L = math.sqrt(max((bx - ax) ** 2 + (by - ay) ** 2, (cx - ax) ** 2 + (cy - ay) ** 2, (cx - bx) ** 2 + (cy - by) ** 2)); eps = .6 * L / abs(d)
        for y in range(max(0, int(math.floor(min(ay, by, cy) - .6))), min(S, int(math.ceil(max(ay, by, cy) + .6)) + 1)):
            for x in range(max(0, int(math.floor(min(ax, bx, cx) - .6))), min(S, int(math.ceil(max(ax, bx, cx) + .6)) + 1)):
                u = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / d; v = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / d; w = 1 - u - v
                if u >= 0 and v >= 0 and w >= 0: T[y, x] = t; B[y, x, 0] = u; B[y, x, 1] = v
                elif T[y, x] < 0 and min(u, v, w) > -eps: u = min(max(u, 0.), 1.); v = min(max(v, 0.), 1. - u); T[y, x] = t; B[y, x, 0] = u; B[y, x, 1] = v
@njit(parallel=True, cache=True)
def grow(T, r):
    """Nearest covered texel for every empty one within r; -1 further off."""
    S = T.shape[0]; J = np.full((S, S), -1, np.int32)
    for y in prange(S):
        for x in range(S):
            if T[y, x] >= 0: continue
            best = 1e9
            for q in range(1, r + 1):
                if best < q * q: break
                for a in range(-q, q + 1):
                    for p in range(4):
                        yy, xx = (y + a, x - q) if p == 0 else (y + a, x + q) if p == 1 else (y - q, x + a) if p == 2 else (y + q, x + a)
                        if 0 <= yy < S and 0 <= xx < S and T[yy, xx] >= 0 and a * a + q * q < best: best = a * a + q * q; J[y, x] = yy * S + xx
    return J
@njit(parallel=True, fastmath=True, cache=True)
def tangent(T, H, M, NL, PU, PV, out):
    """Add the fine height to the sculpt's normal M and express it in the frame the shader will use."""
    S = T.shape[0]
    for y in prange(S):
        for x in range(S):
            t = T[y, x]
            if t < 0: continue
            hx = hy = 0.; h0 = H[y, x]; a = x + 1 < S and T[y, x + 1] >= 0; b = x > 0 and T[y, x - 1] >= 0; c = y + 1 < S and T[y + 1, x] >= 0; d = y > 0 and T[y - 1, x] >= 0
            if a and b: hx = (H[y, x + 1] - H[y, x - 1]) * .5
            elif a: hx = H[y, x + 1] - h0
            elif b: hx = h0 - H[y, x - 1]
            if c and d: hy = (H[y + 1, x] - H[y - 1, x]) * .5
            elif c: hy = H[y + 1, x] - h0
            elif d: hy = h0 - H[y - 1, x]
            pu = PU[t]; pv = PV[t]; n = NL[y, x]; m = M[y, x]                                                       # pu, pv: metres per texel
            g11 = pu[0] * pu[0] + pu[1] * pu[1] + pu[2] * pu[2]; g22 = pv[0] * pv[0] + pv[1] * pv[1] + pv[2] * pv[2]; g12 = pu[0] * pv[0] + pu[1] * pv[1] + pu[2] * pv[2]; D = g11 * g22 - g12 * g12 + 1e-20; ca = (g22 * hx - g12 * hy) / D; cb = (g11 * hy - g12 * hx) / D
            gx, gy, gz = ca * pu[0] + cb * pv[0], ca * pu[1] + cb * pv[1], ca * pu[2] + cb * pv[2]; L = math.sqrt(gx * gx + gy * gy + gz * gz); k = min(1., 1.6 / (L + 1e-9)); mx, my, mz = m[0] - gx * k, m[1] - gy * k, m[2] - gz * k; l = 1 / math.sqrt(mx * mx + my * my + mz * mz + 1e-12); mx *= l; my *= l; mz *= l
            tx, ty, tz = pv[1] * n[2] - pv[2] * n[1], pv[2] * n[0] - pv[0] * n[2], pv[0] * n[1] - pv[1] * n[0]; bx, by, bz = n[1] * pu[2] - n[2] * pu[1], n[2] * pu[0] - n[0] * pu[2], n[0] * pu[1] - n[1] * pu[0]
            s = 1. if (tx * pu[0] + ty * pu[1] + tz * pu[2]) >= 0 else -1.; q = s / math.sqrt(max(tx * tx + ty * ty + tz * tz, bx * bx + by * by + bz * bz) + 1e-20); tx *= q; ty *= q; tz *= q; bx *= q; by *= q; bz *= q
            a11 = tx * tx + ty * ty + tz * tz; a22 = bx * bx + by * by + bz * bz; a12 = tx * bx + ty * by + tz * bz; r1 = mx * tx + my * ty + mz * tz; r2 = mx * bx + my * by + mz * bz; D = a11 * a22 - a12 * a12 + 1e-9; u = (a22 * r1 - a12 * r2) / D; v = (a11 * r2 - a12 * r1) / D; w = max(mx * n[0] + my * n[1] + mz * n[2], .06)
            l = 1 / math.sqrt(u * u + v * v + w * w); out[y, x, 0] = u * l; out[y, x, 1] = v * l; out[y, x, 2] = w * l


def hp(name, kind, sig):
    a = hd.scan(name, kind); a = a[..., None] if a.ndim == 2 else a; return (a - gaussian_filter(a, (sig, sig, 0), mode='wrap')).astype(F4)
def occlusion(sc, P, N, rays, far=3.2, seed=0):
    r0 = np.random.default_rng(seed); o = np.zeros(len(P), F4); n = len(P)
    for k in range(0, n, 400000):
        p = P[k:k + 400000]; m = N[k:k + 400000]; c = np.zeros(len(p), F4)
        for _ in range(rays): d = r0.normal(size=p.shape).astype(F4); d /= np.linalg.norm(d, axis=1, keepdims=True); d += m * 1.001; d /= np.linalg.norm(d, axis=1, keepdims=True); _, t, _, _ = sc.hit(p + m * .010, d); c += np.where(t > 1e4, 1, np.clip(t / far, 0, 1) ** .8)
        o[k:k + 400000] = c / rays
    return o


mix = lambda a, b, t: a + (b - a) * (np.asarray(t, F4)[:, None] if np.ndim(t) == 1 else t)
col = lambda *c: np.array(c, F4)[None]
LUM = np.array([.3, .59, .11], F4)
class Painter:
    def __init__(s, A):
        s.A = A; s.cliff = hd.scan('marble_cliff_05', 'col'); s.worn = hd.scan('worn_rock_natural_01', 'col'); s.bark = hd.scan('bark_platanus', 'col', 1024); s.hc = hp('marble_cliff_05', 'hgt', 7); s.hw = hp('worn_rock_natural_01', 'hgt', 10); s.hp = hp('ganges_river_pebbles', 'hgt', 12); s.hb = hp('bark_platanus', 'hgt', 24); s.hide = hd.load(keys=('col', 'rgh', 'ao'))
    def skin(s, P, N, Q, a, sid, S, d):
        """P, N sculpted pose; Q shut pose; a: attributes from the sculpt -> colour, roughness, fine height, emissive, strength of the fine normals."""
        fb = lambda f, o, k, X=Q: fbm_arr(X, f, o, k) * .5 + .5; r1, r2, r3, r4 = [S['r'][sid, i].astype(F4) for i in range(4)]; kind = S['kind'][sid]; D = Q - S['P'][sid]; sx, sy = (D * S['B'][sid]).sum(1).astype(F4), (D * S['T'][sid]).sum(1).astype(F4); rock = np.clip(a['horn'] + a['brow'] + a['boulder'], 0, 1); ins = a['inside']; lid = a['lid']; root = a['root']; up = N[:, 1]
        # stone of the scales
        C = slab_read(sx, sy, r1, r2, r3, r4, s.cliff, 2.6); lum = C @ LUM; C = lum[:, None] + (C - lum[:, None]) * .95; C = np.power(np.clip(C, 1e-4, 1), 1.18) * .86; zone = fb(.45, 3, 70); l1 = fb(9, 3, 83)
        C *= (.80 + .30 * r1 + .16 * (zone - .5))[:, None]; C = mix(C, C * col(.96, .80, .62), ss(.35, .75, zone * .8 + .35 * (r2 - .5)) * .60); C = mix(C, C * col(.72, .78, .84), ss(.55, .15, r3 * .5 + zone * .5) * .55); C *= np.where(r4 > .93, .62, 1.)[:, None]
        pale = np.clip((kind == 3) + (kind == 1) * (S['low'][sid]) * .8 + .55 * (kind == 2) + ss(-.45, -.8, N[:, 1]) * .5, 0, 1) * (1 - rock); back = ss(.35, .85, up) * (1 - pale) * (.45 + .55 * ss(7.5, 3., Q[:, 2])); C = mix(C, C * col(.52, .54, .56), back * .8)
        wr = tri(Q, N, s.worn, 2.); lw = wr @ LUM; C = mix(C, np.stack([lw * 1.02, lw * .96, lw * .84], 1) * (1.25 + .35 * (r1[:, None] - .5)) * .60 + C * .42, pale * .85)
        C = mix(C, C * col(1.35, .82, .50), ss(.56, .84, fb(.8, 5, 73) + .10 * (r2 - .5)) * .40)
        # cliffs of brow and crown: beds of two stones, paler to the summits, dark where rain runs
        R = tri(P, N, s.cliff, 2.6); lr = R @ LUM; R = lr[:, None] + (R - lr[:, None]) * .8; R = np.power(np.clip(R, 1e-4, 1), 1.15) * .80; bed = a['bed']; b1 = ss(.35, .65, fbm_arr(np.stack([bed * 1.9, bed * 0 + 3.3, P[:, 0] * .15], 1).astype(F4), 1., 3, 171) * .5 + .5); R = mix(R * col(.66, .66, .70), R * col(1.12, 1.02, .88), b1); R *= (.56 + .62 * ss(2.2, 5.0, P[:, 1] + .5 * (fb(1.2, 3, 174, P) - .5)))[:, None] * col(.93, .98, 1.05); R = mix(R, R * col(1.28, .84, .58), ss(.55, .8, fb(.9, 4, 172, P)) * .35)
        rain = ss(.52, .8, fbm_arr(P * np.array([3.4, .5, 3.4], F4), 1., 4, 173) * .5 + .5) * ss(.75, .2, up); R = mix(R, R * col(.50, .52, .54), rain * .6); C = mix(C, R, rock); lum = C @ LUM
        calc = ss(.60, .80, fbm_arr(Q * np.array([2.6, .5, 2.6], F4), 1., 4, 77) * .5 + .5) * ss(.5, -.3, up) * (.4 + .6 * ss(.02, .10, a['e'])) * (1 - rock); C = mix(C, col(.56, .54, .48) * (.6 + .8 * lum[:, None]), calc * .45)
        cav = np.clip(a['cav'] * 1.1, -1, 1); edge = np.clip(-cav, 0, 1); pit_ = np.clip(cav, 0, 1); seam = a['seam']; dirt = np.clip(seam + .6 * pit_, 0, 1) * (1 - ins); C = mix(C, col(.040, .034, .028) * (.6 + 1.2 * lum[:, None]), dirt * .80); C = mix(C, C * .35, a['crack'] * .8); C = mix(C, C * 1.45 + .025, edge * .45 * (1 - dirt)); C = mix(C, C * 1.20 + .02, np.clip(-a['cv2'], 0, 1) * .25); C = mix(C, C * .55, a['chip'] * .25 + a['pit'] * .9)
        # lichen, rust, black crust, moss where water lies
        l0 = fb(2., 5, 81); lz = ss(-.2, .7, up); li = ss(.60, .665, l0 * .72 + l1 * .28 + .07 * lz - .045 - .05 * pale) * (1 - .8 * dirt); C = mix(C, col(.235, .245, .185) * (.66 + .6 * l1[:, None]) * (.85 + .2 * ss(0, .5, np.sin(l0 * 90) * .5 + .5)[:, None]), li * .62); o0 = fb(3.4, 4, 85); C = mix(C, col(.27, .125, .035) * (.55 + .8 * l1[:, None]), ss(.72, .76, o0 * .75 + l1 * .25 + .04 * lz) * (1 - dirt) * .45); C = mix(C, col(.030, .030, .028), ss(.66, .74, fb(5.2, 5, 87)) * .42 * (1 - pale * .7) * (1 - a['tearz']) * (1 - lid) * ss(1.2, 1.9, np.hypot(Q[:, 1] - 1., Q[:, 2] - 4.)))
        mo = np.clip(ss(.45, .95, ss(.1, .8, up) * .8 + .75 * (fb(1.4, 4, 89) * 2 - 1)) * np.clip(seam * .9 + pit_ * .7 + .55 * a['boulder'] * ss(.3, .8, up) + .5 * rock * ss(.55, .9, up), 0, 1) * ss(7.2, 4.2, Q[:, 2]), 0, 1); C = mix(C, col(.036, .042, .016) * (.6 + .9 * l1[:, None]), mo * .78)
        rgh = .80 + .10 * np.clip(1 - lum * 2, -1, 1) - pale * .14 * ss(.02, .15, a['e']) + .10 * li + .10 * mo + .08 * dirt - .10 * edge
        # roots, lids
        bk = tri(Q, N, s.bark, .9); C = mix(C, bk * col(.62, .55, .46) * (.55 + .6 * l1[:, None]), root); rgh = mix2(rgh, .86, root); sk = C * .62 + col(.05, .043, .036); C = mix(C, sk * (.75 + .5 * fb(30, 2, 95)[:, None]), lid * .9); rgh = mix2(rgh, .58, lid)
        # the lime of his tears: pale, ribbed, still wet down the middle
        te = a['tear']; fl = a['flow']; tz = a['tearz'] * (1 - ins); C = mix(C, C * col(.50, .50, .49), tz * (.35 + .5 * ss(.35, .7, fb(2.6, 4, 98)))); rgh = mix2(rgh, .48, tz * .7); lime = mix(np.broadcast_to(col(.46, .425, .345), C.shape), np.broadcast_to(col(.33, .345, .30), C.shape), ss(-.2, .5, fl)) * (.55 + .7 * l1[:, None]); lime = mix(lime, lime * .62, ss(.50, .85, fbm_arr(Q * np.array([11, 1.6, 11], F4), 1., 4, 96) * .5 + .5) * .7); C = mix(C, lime, ss(.10, .75, te) * .80); rgh = mix2(rgh, .40, ss(.1, .7, te))
        # old wounds; the glass left by lightning
        C = mix(C, col(.055, .030, .024) * (.6 + .9 * l1[:, None]), a['gash'] * .85); bo = a['bolt']; C = mix(C, mix(np.broadcast_to(col(.020, .021, .025), C.shape), np.broadcast_to(col(.34, .35, .34), C.shape), ss(.55, .9, fb(14, 3, 97)) * .5), ss(.25, .8, bo)); C = mix(C, C * .55, ss(.02, .3, bo) * (1 - ss(.3, .8, bo))); rgh = mix2(rgh, .42, ss(.3, .8, bo))
        # the mouth: dark wet flesh paling to the gums, going green toward the light below
        v1 = fbm_arr(Q, 3.2, 4, 191); ve = 1 - np.abs(fbm_arr(Q, 2.6, 4, 192)); z = Q[:, 2]; fh = mix(np.broadcast_to(col(.050, .026, .029), C.shape), np.broadcast_to(col(.125, .078, .072), C.shape), ss(-.2, .6, v1) * .6 + .5 * np.clip(-a['cav'], 0, 1)); fh = mix(fh, col(.045, .020, .030), ss(.86, .97, ve) * .55 + pit_ * .5); fh = mix(fh, fh * col(.42, .78, .80), ss(4.5, 1.6, z)); fh = mix(fh, C * .55 + .5 * fh, ss(.9, .25, ins)); C = mix(C, fh, ins); rgh = mix2(rgh, .30 + .16 * l1, ins)
        # where the neck joins it is the hide
        na = a['nape']
        if (na > .002).any(): k = na > .002; u, v = hide_uv(Q[k]); C[k] = mix(C[k], sample_big(s.hide['col'], u, v), na[k]); rgh[k] = mix2(rgh[k], sample_big(s.hide['rgh'], u, v)[:, 0], na[k])
        h = slab_read(sx, sy, r1, r2, r3, r4, s.hc, 2.6)[:, 0] * .0085 * (1 - rock) * (1 - .4 * pale) + tri(P, N, s.hc, 2.6)[:, 0] * .0125 * rock + tri(Q, N, s.hw, 1.3)[:, 0] * .0016; h = h * (1 - seam * .7) + seam * tri(Q, N, s.hp, 1.)[:, 0] * .008; h = h * (1 - root) + root * tri(Q, N, s.hb, .9)[:, 0] * .010; wr = np.abs(fbm_arr(Q, 17., 3, 181)); h = h * (1 - lid) + lid * (-.008 * wr + .003 * fbm_arr(Q, 48., 2, 182)); h *= 1 - .75 * ss(.1, .6, te); pap = crack3(Q.astype(F4), .034, .25, 41); h = h * (1 - ins) + ins * (np.minimum(pap, .010) * .30 + fbm_arr(Q, 30., 2, 183) * .0016); h *= 1 - .8 * bo
        em = ins * (ss(3.7, .4, z) ** 2 * (.55 + .7 * ss(.3, .8, v1 * .5 + .5)) + .30 * ss(.9, .98, ve) * ss(5.2, 2.6, z)); em = em * .75; E = em[:, None] * col(.10, .86, .78); E = np.where(ss(0, 1, em)[:, None] > .6, E + (em[:, None] - .5).clip(0) * col(.25, .2, .2), E); return C, rgh, h.astype(F4), E
    def part(s, P, N, st, kind, g):
        fb = lambda f, o, k, X=P: fbm_arr(X, f, o, k) * .5 + .5; n = len(P); C = np.zeros((n, 3), F4); r = np.full(n, .5, F4); h = np.zeros(n, F4); E = np.zeros((n, 3), F4); a, b = st[:, 0].astype(F4), st[:, 1].astype(F4); tone = (np.sin(g * 12.9898) * 43758.5453) % 1
        k = kind == 1
        if k.any():
            X = P[k].astype(F4); c1 = crack3(X, .105, .20, 51); c2 = crack3(X, .045, .2, 52); q = np.minimum(c1, .030) / .030; fold = np.sin(a[k] * 34 + 2.5 * fbm_arr(X, 3., 2, 53)); R = tri(X, N[k], s.cliff, 1.3); l = R @ LUM; R = (l[:, None] + (R - l[:, None]) * .8) * .58; R = R * (.55 + .55 * ss(0, .5, q))[:, None]; R = mix(R, R * col(.80, .66, .56), .5); rim = ss(.045, .0, a[k]); R = mix(R, col(.035, .026, .024), rim * .9); R = mix(R, R * 1.35 + .012, ss(.5, 1, fold) * .25 * (1 - rim)); C[k] = R; r[k] = .66 - .34 * rim; h[k] = q * .010 + np.minimum(c2, .012) * .25 + fold * .0045
        k = kind == 2
        if k.any():
            X = P[k].astype(F4); s_ = a[k]; t = tone[k]; L = np.stack([b[k] * 9 + t * 50, s_ * 1.6, t * 90], 1).astype(F4); gr = fbm_arr(L, 1., 4, 61) * .5 + .5; pi = fbm_arr(X, 11., 3, 62) * .5 + .5; cr = crack3(np.stack([b[k] * 1.3 + t * 9, s_ * .35, t * 30], 1).astype(F4), .22, .3, 63); R = mix(np.broadcast_to(col(.150, .098, .052), (k.sum(), 3)), np.broadcast_to(col(.470, .405, .290), (k.sum(), 3)), ss(.12, .55, s_ + .25 * (gr - .5))); R = mix(R, col(.60, .565, .47), ss(.55, 1., s_)); R = R * (.72 + .34 * gr + .22 * (t - .5))[:, None]; R = mix(R, col(.075, .055, .035), ss(.62, .80, pi) * .55 * ss(.9, .3, s_)); ck = ss(.010, .002, cr) * (gr > .42); R = mix(R, col(.04, .028, .02), ck * .75); C[k] = R; r[k] = .34 + .22 * ss(.5, .1, s_) + .10 * (gr - .5); h[k] = (gr - .5) * .008 * ss(1., .6, s_) - ck * .005 - ss(.62, .8, pi) * .004
        k = kind == 3
        if k.any():
            X = P[k].astype(F4); pa = crack3(X, .028, .2, 71); R = np.broadcast_to(col(.050, .036, .046), (k.sum(), 3)) * (.7 + .7 * fb(4, 3, 72, X)[:, None]); R = mix(R, col(.15, .060, .062), ss(.35, .0, a[k]) * .7); R = mix(R, col(.016, .014, .020), ss(.74, .9, a[k]) * .6); C[k] = R; r[k] = .30 + .1 * fb(9, 2, 73, X); h[k] = np.minimum(pa, .008) * .35; E[k] = (ss(.30, .0, a[k]) * .18)[:, None] * col(.10, .86, .78)
        k = kind == 4
        if k.any():
            X = P[k].astype(F4); L = np.stack([b[k] * 7 + g[k], a[k] * 2.2, g[k] * 1.7], 1).astype(F4); fi = fbm_arr(L, 1., 5, 81); cr = ss(.16, .02, np.abs(fi)); R = np.broadcast_to(col(.250, .222, .185), (k.sum(), 3)) * (.62 + .6 * fb(6, 3, 82, X) + .3 * fi)[:, None]; R = mix(R, col(.035, .028, .022), cr * .8); R = mix(R, col(.23, .245, .17), ss(.60, .7, fb(5, 3, 84, X)) * .5); C[k] = R; r[k] = .84; h[k] = -cr * .007 + fi * .004
        return C, r, h, E
def mix2(a, b, t): return (a + (b - a) * t).astype(F4)
def sample_big(T, u, v):
    """The 4K hide sheet, bilinear, without loading all of it."""
    n, m = T.shape[0], T.shape[1]; x = np.clip(u / hd.WU * m - .5, 0, m - 1.001); y = (v / hd.WV * n - .5) % n; p = x.astype(int); q = y.astype(int) % n; f = (x - p)[:, None].astype(F4); g = (y - np.floor(y))[:, None].astype(F4); q1 = (q + 1) % n
    o = np.argsort(q); back = np.empty_like(o); back[o] = np.arange(len(o)); g_ = lambda a, b: np.asarray(T[a[o], b[o]], F4).reshape(len(o), -1)[back]; return (g_(q, p) * (1 - f) + g_(q, p + 1) * f) * (1 - g) + (g_(q1, p) * (1 - f) + g_(q1, p + 1) * f) * g


def main(S=4096):
    hz = np.load(f'{OUT}/high.npz'); lz = np.load(f'{OUT}/low.npz'); HV, HN, HF = hz['V'], hz['N'], hz['F']; sc = Scene(HV, HF); log('sculpt', len(HF))
    names = ['e', 'inside', 'horn', 'brow', 'boulder', 'hood', 'root', 'crack', 'seam', 'chip', 'pit', 'tear', 'tearz', 'flow', 'gash', 'bolt', 'lid', 'nape', 'bed']; A = {k: hz['a_' + k] for k in names}; A['h'] = hz['h']; SD = {k[2:]: hz[k] for k in hz.files if k.startswith('s_')}; sid = hz['a_sid']; w = hz['w']
    # everything together for the shadows in the folds, and the curvature of the sculpt
    ap = f'{OUT}/ao.npz'
    if not os.path.exists(ap) or os.path.getmtime(ap) < max(os.path.getmtime(f'{OUT}/{f}.npz') for f in ('high', 'low')):
        kp = lz['K'] > 0; LF = lz['F']; pf = LF[kp[LF[:, 0]]]; LV = lz['V']; big = Scene(np.concatenate([HV, LV.astype(F4)]), np.concatenate([HF, (pf + len(HV)).astype(np.int32)])); Ad = adj(HF.astype(np.int64), len(HV)); ao = occlusion(big, HV, HN, 14); ao = Ad @ ao * .6 + ao * .4; ao = Ad @ ao * .5 + ao * .5; log('occlusion'); B = HV.astype(F4)
        for i in range(4): B = Ad @ B
        cv = ((B - HV) * HN).sum(1); cv = Ad @ cv; cv1 = np.clip(cv / .006, -1, 1)
        for i in range(26): B = Ad @ B
        cv = ((B - HV) * HN).sum(1); cv2 = np.clip((Ad @ cv) / .03, -1, 1); k = np.nonzero(kp)[0]; lao = np.ones(len(LV), F4); lao[k] = occlusion(big, LV[k].astype(F4), lz['N'][k].astype(F4), 40); np.savez(ap, ao=ao.astype(F4), cav=cv1.astype(F4), cv2=cv2.astype(F4), lao=lao); del big, B, Ad; log('curvature')
    az = np.load(ap); A['cav'] = az['cav']; A['cv2'] = az['cv2']; A['ao'] = az['ao']; lao = az['lao']
    V, N, U, Fa, K, St, Gr = [lz[k] for k in ('V', 'N', 'UV', 'F', 'K', 'st', 'g')]; T = np.full((S, S), -1, np.int32); B = np.zeros((S, S, 2), F4); raster(U.astype(float), Fa, S, T, B); idx = np.nonzero(T.ravel() >= 0)[0]; log('texels', len(idx), round(len(idx) / S / S, 3)); d1, d2 = V[Fa[:, 1]] - V[Fa[:, 0]], V[Fa[:, 2]] - V[Fa[:, 0]]; u1, u2 = (U[Fa[:, 1]] - U[Fa[:, 0]]).astype(float) * S, (U[Fa[:, 2]] - U[Fa[:, 0]]).astype(float) * S; D = u1[:, 0] * u2[:, 1] - u2[:, 0] * u1[:, 1]; D = np.where(np.abs(D) < 1e-9, 1e-9, D)[:, None]; PU = ((d1 * u2[:, 1:] - d2 * u1[:, 1:]) / D).astype(F4); PV = ((d2 * u1[:, :1] - d1 * u2[:, :1]) / D).astype(F4)
    pn = Painter(A); C = np.zeros((S, S, 3), np.uint8); Ar = np.zeros((S, S, 3), np.uint8); Em = np.zeros((S, S, 3), np.uint8); H = np.zeros((S, S), F4); M = np.zeros((S, S, 3), F4); NL = np.zeros((S, S, 3), F4); enc = lambda c: (np.clip(c, 0, 1) ** (1 / 2.2) * 255 + .5).astype(np.uint8); miss = 0
    from scipy.spatial import cKDTree
    tree = None; W = 1000000
    for k in range(0, len(idx), W):
        ix = idx[k:k + W]; t = T.ravel()[ix]; b = B.reshape(-1, 2)[ix]; f = Fa[t]; bw = np.stack([1 - b[:, 0] - b[:, 1], b[:, 0], b[:, 1]], 1)[..., None]; P = (V[f] * bw).sum(1); n = (N[f] * bw).sum(1); ln = np.linalg.norm(n, axis=1, keepdims=True); fn = np.cross(d1[t], d2[t]); fn /= np.linalg.norm(fn, axis=1, keepdims=True) + 1e-12; n = np.where(ln > 1e-3, n / np.maximum(ln, 1e-3), fn); kd = K[f[:, 0]]; c_ = np.zeros((len(ix), 3), F4); r_ = np.zeros(len(ix), F4); h_ = np.zeros(len(ix), F4); e_ = np.zeros((len(ix), 3), F4); a_ = np.ones(len(ix), F4); hh = np.zeros(len(ix), F4); m_ = n.astype(F4); s0 = kd == 0
        if s0.any():
            p, q = P[s0], n[s0]; tr, tf, hu, hv = sc.hit(p + q * .14, -q); hnb = np.zeros(len(p), bool); ok = (tr >= 0) & (tf < .34); hb = np.stack([1 - hu - hv, hu, hv], 1).astype(F4); hf = HF[np.maximum(tr, 0)]; hn = (HN[hf] * hb[..., None]).sum(1); ok &= (hn * q).sum(1) > .05
            if (~ok).any():
                if tree is None: tree = cKDTree(HV)
                _, j = tree.query(p[~ok], workers=3); hf[~ok] = j[:, None]; hb[~ok] = 1 / 3; miss += int((~ok).sum())
            g = lambda X: (X[hf] * (hb if X.ndim == 1 else hb[..., None])).sum(1); hp_ = g(HV); hn = g(HN); hn /= np.linalg.norm(hn, axis=1, keepdims=True) + 1e-9; at = {x: g(y) for x, y in A.items()}; wj = g(w)[:, None]; Q = hp_ + wj * (jaw_shut(hp_) - hp_); near = np.take_along_axis(hf, hb.argmax(1)[:, None], 1)[:, 0]; c, r, h, e = pn.skin(hp_.astype(F4), hn.astype(F4), Q.astype(F4), at, sid[near], SD, None); c_[s0] = c; r_[s0] = r; h_[s0] = h; e_[s0] = e; a_[s0] = at['ao']; hh[s0] = at['h'] + h; m_[s0] = hn
        if (~s0).any(): o = ~s0; c, r, h, e = pn.part(P[o], n[o], (St[f[o]] * bw[o]).sum(1), kd[o], Gr[f[o, 0]].astype(float)); c_[o] = c; r_[o] = r; h_[o] = h; e_[o] = e; a_[o] = (lao[f[o]] * bw[o, :, 0]).sum(1); hh[o] = .10
        C.reshape(-1, 3)[ix] = enc(np.clip(c_, .004, .85)); Ar.reshape(-1, 3)[ix] = (np.clip(np.stack([np.clip(a_ * 1.06, 0, 1), np.clip(r_, .1, .98), np.clip((hh + .15) * 2, 0, 1)], 1), 0, 1) * 255 + .5).astype(np.uint8); Em.reshape(-1, 3)[ix] = enc(e_ * .8); H.ravel()[ix] = h_; M.reshape(-1, 3)[ix] = m_; NL.reshape(-1, 3)[ix] = n; log('painted', k + len(ix), 'missed', miss)
    del sc, A, hz, HV, HN, HF, tree, pn, B
    O = np.zeros((S, S, 3), F4); O[..., 2] = 1; tangent(T, H, M, NL, PU, PV, O); Nm = ((O * .5 + .5) * 255 + .5).astype(np.uint8); del O, M, NL
    # fine height darkens its own pits
    ga = gaussian_filter(H, 3.) ; wt = gaussian_filter((T >= 0).astype(F4), 3.); c = np.clip((ga / np.maximum(wt, .05) - H) / .006, 0, 1) * (T >= 0); Ar[..., 0] = (Ar[..., 0] * (1 - .45 * c)).astype(np.uint8); C[:] = (C * (1 - .22 * c[..., None])).astype(np.uint8); del ga, wt, c
    J = grow(T, 10); e = J >= 0; j = J[e]
    for X, bg in ((C, (118, 108, 96)), (Ar, (200, 205, 128)), (Em, (0, 0, 0)), (Nm, (128, 128, 255))): X[T < 0] = bg; X[e] = X.reshape(-1, 3)[j]
    for X, nm in ((C, 'col'), (Nm, 'nrm'), (Ar, 'arm'), (Em, 'emi')): Image.fromarray(X).save(f'{OUT}/head_{nm}.png', compress_level=1)
    log('saved')
if __name__ == '__main__': main(int(sys.argv[1]) if len(sys.argv) > 1 else 4096)
