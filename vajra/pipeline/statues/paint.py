"""Weathered stone, ash and scorched rock: colour, roughness, fine occlusion and grain normal for baked texels. Everything is a function of position, so charts never show."""
import numpy as np
from clay import F, fbm_arr, ss, rot
A = lambda *c: np.array(c, F)
# worship leaves its marks: (x, y, z, radius) of vermilion and turmeric touched on by many hands
TOUCH = {'elephant_guard': [((0, 1.86, 1.10), .20, 'v'), ((.28, .36, 1.02), .13, 't'), ((-.28, .36, 1.02), .13, 't')], 'lion_yali': [((0, 2.20, .64), .075, 'v')], 'makara_head': [((0, .98, .55), .10, 'v')], 'kirtimukha_panel': [((0, 2.28, .30), .15, 'v')],
         'dvarapala_relief': [((-.18, .47, .10), .13, 't'), ((.10, .47, .10), .13, 't')], 'lotus_pedestal': [((0, .80, 0), .26, 't'), ((.05, .80, .02), .12, 'v')], 'indra_relief': [((.95, 1.62, .15), .13, 'v')]}
HUE = {'elephant_guard': (0, 1.0), 'lion_yali': (.15, .96), 'makara_head': (.3, 1.04), 'kirtimukha_panel': (-.1, 1.0), 'dvarapala_relief': (.1, 1.02), 'lotus_pedestal': (.25, 1.08), 'serpent_relief': (.45, 1.08), 'indra_relief': (.7, 1.12)}


def nz(P, f, o, s, q=(1, 1, 1)): return .5 + .75 * fbm_arr((P * np.array(q, F)).astype(F), f, o, s).astype(F)


def paint(n, tone, P, N, oc, cu, scale, ex):
    lo = [paint_chunk(n, tone, P[i:i + 2000000], N[i:i + 2000000], [o[i:i + 2000000] for o in oc], cu[i:i + 2000000], scale, ex) for i in range(0, len(P), 2000000)]; return {k: np.concatenate([a[k] for a in lo]) for k in lo[0]}


def grain(P, N, scale, amps):
    """Pits and tool tooth too fine for the clay: tilt the normal by noise gradients."""
    for f, a, s in amps:
        f /= scale; e = .35 / f; b = nz(P, f, 3, s); g = np.stack([nz(P + np.eye(3, dtype=F)[k] * F(e), f, 3, s) - b for k in range(3)], 1) * (a / .35); N = N - g + N * (g * N).sum(1, keepdims=True)
    return N / np.linalg.norm(N, axis=1, keepdims=True)


def paint_chunk(n, tone, P, N, oc, cu, scale, ex):
    o1, o2, o3, o4 = oc; u = F(1 / scale); p = P * u; up = np.clip(N[:, 1], 0, 1); wall = 1 - np.abs(N[:, 1]); mix = lambda a, b, t: a + (b - a) * (t[:, None] if np.ndim(t) else t)
    big, mid, fine, spk = nz(p, 1.3, 4, 1), nz(p, 6, 4, 2), nz(p, 34, 3, 3), nz(p, 150, 2, 4); edge = ss(.10, .55, cu + .25 * (mid - .5)); cav = np.clip(1.25 - 1.25 * (o1 * .45 + o2 * .55), 0, 1); cav = ss(.10, .75, cav + .3 * (mid - .5)); open_ = o3 * o4
    ao = np.clip(o1 * (.35 + .65 * o2) * (.55 + .45 * o3), .05, 1)
    if tone == 'stone':
        w, g = HUE.get(n, (0, 1)); base = mix(A(.285, .279, .258), A(.345, .302, .240), np.full(len(P), w, F)) * g; q = P @ rot((1, 0, .3), 24).astype(F); band = nz(q, 2.0, 3, 5, (1, 9, 1))
        c = base * (1 + .55 * (big - .5) + .30 * (band - .5) + .26 * (mid - .5) + .22 * (fine - .5))[:, None]; c = mix(c, c * A(1.10, .99, .84), ss(.45, .7, nz(p, 2.3, 4, 6))); c *= (1 + .55 * (spk - .5))[:, None]; c = mix(c, A(.46, .45, .42), ss(.70, .78, nz(p, 210, 1, 9)) * .35)      # feldspar flecks
        st = ss(.50, .72, nz(p, 7., 4, 7, (1, .07, 1)) + .22 * (nz(p, 1.1, 3, 8) - .35)) * ss(.35, .8, wall) * (.45 + .55 * ss(.2, .9, open_)); c = mix(c, c * A(.44, .46, .43), st * .80)                # black algae where rain runs down
        pale = ss(.60, .78, nz(p, 5., 4, 17, (1, .10, 1))) * ss(.35, .8, wall); c = mix(c, c * 1.28 + .018, pale * .55)                                                                                  # lime washed out of the joints
        c = mix(c, c * 1.38 + .012, edge * .62); c = mix(c, c * A(.34, .29, .235), cav * .80); dust = ss(.45, .95, up) * (.35 + .65 * ss(.35, .65, mid)) * ss(.25, .8, o3); c = mix(c, A(.34, .285, .21), dust * .42)
        l = nz(p, 9, 3, 11); l2 = nz(p, 48, 3, 12); ex_ = ss(.55, .9, open_) * (.35 + .65 * up); li = ss(.60, .66, l + .20 * (l2 - .5)) * ex_; c = mix(c, A(.37, .385, .29) * (1 + .5 * (l2 - .5))[:, None], li * .72); lo_ = ss(.655, .69, nz(p, 12, 3, 13) + .16 * (l2 - .5)) * ex_; c = mix(c, A(.42, .255, .060), lo_ * .62)
        damp = ss(.55, .0, P[:, 1] + .35 * (big - .5)) * (.5 + .5 * mid); c = mix(c, c * A(.62, .66, .52), damp * .60)
        r = .80 + .10 * (mid - .5) + .10 * (spk - .5) - .20 * edge - .10 * st; r = np.where(cav > .01, r + cav * .12, r); r = mix(r[:, None], A(.95), np.maximum(li, lo_) * .8)[:, 0]
        for q, R, k in TOUCH.get(n, []):
            d = np.linalg.norm((P - A(*q)) / R, axis=1); m = ss(1.15, .25, d + .9 * (mid - .5) + .5 * (fine - .5)) * ss(.2, .7, o2 + .25); c = mix(c, A(.36, .022, .012) if k == 'v' else A(.50, .27, .028), m * .82 * (.55 + .45 * (1 - cav)) * (.6 + .4 * ss(.3, .6, spk))); r = r + m * .05
        G = grain(P, N, 1., ((230., .16, 21), (62., .12, 22)))
    elif tone == 'rock':                                                                          # basalt by the forge: strata, soot and burnt iron round every crack
        q = P[:, 1] * .97 + P[:, 0] * .20 + 1.1 * (nz(P, .30, 4, 11)); band = nz(np.stack([0 * q, q, 0 * q], 1).astype(F), 3.2, 3, 31); c = mix(A(.150, .135, .122), A(.235, .195, .155), ss(.35, .65, band)) * (1 + .6 * (big - .5) + .45 * (mid - .5) + .5 * (fine - .5) + .5 * (spk - .5))[:, None]
        from scipy.spatial import cKDTree
        C = np.concatenate([ex[k] for k in ex.files if k.startswith('x_') and k.endswith('_0')]); W = np.concatenate([ex[k] for k in ex.files if k.startswith('x_') and k.endswith('_1')]); d, i = cKDTree(C).query(P, distance_upper_bound=2.2, workers=3); wi = np.where(np.isfinite(d), W[np.minimum(i, len(W) - 1)], .1); d = np.where(np.isfinite(d), d, 2.2) / (wi / .12); d = (d * (1 + .9 * (mid - .5))).astype(F)
        c = mix(c, c * 1.32 + .010, edge * .6); c = mix(c, c * A(.36, .30, .26), cav * .75); st = ss(.50, .70, nz(p, 5., 4, 7, (1, .08, 1))) * wall; c = mix(c, c * .50, st * .6); c = mix(c, A(.27, .235, .19), ss(.5, .95, up) * .45 * ss(.3, .6, mid))
        c = mix(c, A(.225, .088, .040) * (1 + .6 * (fine - .5))[:, None], ss(1.25, .45, d) * .62 * ss(.25, .6, mid + .2)); c = mix(c, A(.030, .026, .024), ss(.62, .22, d) * .88); r = .84 + .12 * (mid - .5) - .15 * edge - .22 * ss(.55, .2, d); G = grain(P, N, scale, ((190., .18, 21), (48., .18, 22), (13., .16, 23)))
    else:                                                                                         # Dadhichi: skin under ash, hair, cloth, straw
        from make import sample
        H = np.clip(sample(ex['hair'].astype(F), ex['hair_lo'], float(ex['hair_h']), P - N * .004), 0, 1); mat = ss(.066, .058, P[:, 1]); far = lambda q, r0, r1: ss(r0, r1, np.min([np.linalg.norm(P - a.astype(F), axis=1) for a in q], axis=0)); cl = ss(float(ex['waist']) + .018, float(ex['waist']) + .010, P[:, 1]) * far(ex['hands'], .070, .078) * far(ex['feet'], .066, .074) * (1 - mat)
        skin = A(.300, .262, .225) * (1 + .5 * (big - .5) + .35 * (mid - .5) + .3 * (fine - .5))[:, None]; ash = ss(.34, .62, mid * .6 + big * .5) * (.4 + .6 * o2); skin = mix(skin, A(.50, .475, .44), ash * .62); v = np.abs(nz(p, 9, 4, 41) - .5); v2 = np.abs(nz(p, 26, 3, 42) - .5); crk = ss(.016, .003, v) * .8 + ss(.018, .004, v2) * ss(.45, .6, mid) * .5; skin = mix(skin, A(.050, .042, .038), np.clip(crk, 0, 1) * .75)
        hair = A(.245, .225, .200) * (1 + .7 * (fine - .5) + .5 * (spk - .5))[:, None]; cloth = A(.47, .375, .265) * (1 + .35 * (mid - .5) + .25 * (fine - .5))[:, None]; cloth = mix(cloth, cloth * A(.55, .50, .46), ss(.5, .75, nz(p, 4, 4, 44)) * .5); straw = A(.38, .295, .150) * (1 + .6 * (nz(P, 40, 3, 45, (.06, 1, 1)) - .5) + .4 * (fine - .5))[:, None]
        c = mix(mix(mix(skin, cloth, cl), hair, H * (1 - cl) * (1 - mat)), straw, mat); c = mix(c, c * A(.36, .30, .25), cav * .72); c = mix(c, c * 1.2 + .01, edge * .35); r = .80 + .12 * (mid - .5) + .10 * ash * (1 - cl) - .06 * edge; G = grain(P, N, 1., ((300., .10, 21), (90., .08, 22)))
    return dict(color=np.clip(c, .004, .9).astype(F), ao=ao.astype(F), rough=np.clip(r, .25, 1).astype(F), normal=G.astype(F))
