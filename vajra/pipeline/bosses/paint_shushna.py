"""Baked earth, salt and the fire under it: strata of ochre and umber, white tide lines, a pale slip on the mask, soot and brick red where the kiln has been at it, and a map of what still glows in the cracks."""
import numpy as np
from clay import F, fbm_arr, ss
from cfg import *
import shushna as S_
from paint_yantra import nz, tilt, A
def paint(n, P, N, oc, cu):
    k = 1500000; L = [chunk(n, P[i:i + k], N[i:i + k], [o[i:i + k] for o in oc], cu[i:i + k]) for i in range(0, len(P), k)]; return {q: np.concatenate([a[q] for a in L]) for q in L[0]}
def chunk(n, P, N, oc, cu):
    o1, o2, o3, o4 = oc; mix = lambda a, b, t: a + (b - a) * (t[:, None] if np.ndim(t) else t); one = np.ones(len(P), F); big, mid, fine, spk = nz(P, 2.2, 4, 1), nz(P, 9, 4, 2), nz(P, 48, 3, 3), nz(P, 210, 2, 4); cav = ss(.20, .80, 1.15 * (1 - (o1 * .45 + o2 * .55)) + .20 * (mid - .5)); edge = ss(.06, .36, cu + .2 * (fine - .5))
    c, r = S_.KILN; mask = n in ('head', 'jaw'); M = P * (np.array([-1, 1, 1], F) if n in ('ribs_r', 'arm_r', 'leg_r') else 1)                                   # the right side was carved as a left
    ax, led, ledf, crf, crw, crd, ro, seed = S_.SK.get(n, ((0, 1, .2), .004, 24., 11., .003, .008, .0025, 9)); w = np.stack([fbm_arr((M * 2.2).astype(F), 1., 3, seed)], 1)[:, 0]; t = (M @ np.array(ax, F)) * ledf + w * 2.6; f = t - np.floor(t); lay = np.floor(t); hv = np.modf(np.abs(np.sin(lay * 12.9898 + seed) * 43758.5453))[0].astype(F)
    # earth in layers
    col = mix(A(.255, .165, .105), A(.355, .250, .165), hv); col = mix(col, A(.205, .118, .072), ss(.72, .78, hv)); col = mix(col, A(.430, .335, .235), ss(.20, .12, hv) * .9); col = col * (.80 + .40 * mid)[:, None] * (.92 + .16 * f)[:, None]; col = mix(col, A(.460, .375, .280), edge * .55); rough = .88 - .10 * edge + .06 * (fine - .5)
    # dust-pale where the wind rubs, dark where it cannot reach
    up = ss(.15, .85, N[:, 1] + .3 * (mid - .5)); col = mix(col, A(.400, .322, .232), up * .45 * o4); col = mix(col, A(.060, .040, .028), cav * .80)
    # salt: a crust on the shoulders, hands and shins, and the white lines a lake leaves as it dies
    y = P[:, 1]; sal = ss(.50, .74, nz(P, 6, 5, 21) + .22 * up + (.10 if n.startswith(('arm', 'leg')) else 0) - .10 * (big - .5)) * ss(.9, .3, cav)
    if n.startswith('leg'): sal = np.maximum(sal, ss(.020, .004, np.abs(y - .62 - .03 * (mid - .5) * 4)) * .9 + ss(.014, .003, np.abs(y - .47 - .03 * (mid - .5) * 4)) * .7); sal = np.maximum(sal, ss(.50, .15, y + .25 * (mid - .5)) * .75 * ss(.35, .6, fine * .5 + mid * .5))
    if n.startswith('arm'): sal = np.maximum(sal, ss(1.55, 2.15, np.abs(P[:, 0]) + .5 * (mid - .5)) * .60 * ss(.30, .6, fine * .5 + big * .5))
    if not mask: cr = ss(.52, .66, spk * .5 + fine * .5); col = mix(col, mix(A(.540, .515, .470), A(.700, .680, .640), cr), sal * (.60 + .35 * cr)); rough = rough + (.62 - rough) * sal * .8
    heat = np.linalg.norm((P - c.astype(F)) / np.array([.36, .44, .34], F), axis=1); emit = 0 * one
    if mask:                                                                                       # a potter's slip over coarse clay, bone pale, rubbed through at the brow
        front = ss(-.030, .010, P[:, 2]) * (S_._mask(P[:, 0], P[:, 1], P[:, 2]) > -.020); slip = mix(A(.500, .425, .330), A(.600, .530, .430), mid * .6 + big * .4); cc = S_.cells(M.astype(F), 11., 3, .35)[:, 0]; hair = ss(.030, .004, S_.cells(M.astype(F), 29., 8, .4)[:, 0]) * ss(.35, .7, mid + .2 * (fine - .5)); rub = ss(.60, .80, nz(P, 13, 5, 33) + .25 * edge); slip = mix(slip, A(.330, .215, .135), rub * .8); slip = mix(slip, A(.095, .062, .045), np.maximum(hair * .75, ss(.085, .015, cc) * .9)); col = mix(col, slip, front); rough = rough * (1 - front) + (.56 + .16 * rub + .12 * hair) * front
        sl = np.maximum(np.abs(P[:, 0]) - S_._slit(P[:, 1]), np.maximum(2.925 - P[:, 1], P[:, 1] - 3.300)); soot = ss(.042, .0, sl + .022 * (mid - .5)) * front; col = mix(col, A(.030, .022, .018), soot * .88); rough = rough + .2 * soot; col = mix(col, A(.300, .095, .045), ss(.058, .030, sl + .02 * (mid - .5)) * (1 - soot) * front * .55); emit = ss(.0055, .0, sl) * front * .9 + ss(.030, .006, cc) * ss(.085, .0, sl) * front * .55
        ja = ss(.010, .0, np.abs(P[:, 1] - S_._seam(P[:, 0]))) * front; emit = np.maximum(emit, ja * .35 * ss(.10, .03, np.abs(P[:, 0]))); inner = (S_._mask(P[:, 0], P[:, 1], P[:, 2]) < -.016) & (P[:, 2] > .0); col = np.where(inner[:, None], A(.055, .022, .014), col); emit = np.where(inner, .30 + .3 * mid, emit)
    else:
        q = S_.cells_skin(M.astype(F), crf, crw, seed); near = ss(1.9, .85, heat)
        h = near * .95
        if n.startswith('arm'): ax_ = np.abs(P[:, 0]); h = .30 * ss(1.05, .35, ax_) + .55 * ss(.10, .0, np.abs(ax_ - 1.10)) + .80 * ss(2.02, 2.42, ax_)
        if n.startswith('leg'): h = .30 * ss(1.15, 1.75, y) + .30 * ss(.10, .0, np.abs(y - .98))
        br = ss(.38, .62, nz(P, 5, 3, 61)); emit = np.exp(-(q / .85) ** 2) * h * (.25 + .75 * br) * ss(.05, .35, 1 - o1 + .25); col = mix(col, A(.245, .075, .035), ss(2.6, .2, q) * h * .55)
        if n in ('trunk', 'ribs_l', 'ribs_r'):                                                     # the side that faces the fire is brick red, then black, then lit
            to = c.astype(F) - P; to[:, 1] *= .6; to /= np.maximum(1e-6, np.linalg.norm(to, axis=1, keepdims=True)); face = np.clip((N * to).sum(1), 0, 1) * ss(1.45, .80, heat) * ss(2.02, 2.12, y); col = mix(col, A(.300, .100, .050), ss(.0, .5, face) * .8); col = mix(col, A(.040, .024, .018), ss(.55, .95, face + .3 * (mid - .5)) * .75); emit = np.maximum(emit, face ** 1.5 * (.16 + .26 * mid))
            sm = ss(1.25, .85, heat) * ss(2.55, 2.80, y) * ss(-.02, .10, P[:, 2]); col = mix(col, A(.028, .021, .017), sm * .7)
    am = [(24, .030, 71, (1, 1, 1)), (95, .055, 72, (1, 1, 1)), (330, .075, 73, (1, 1, 1))] if not mask else [(30, .010, 71, (1, 1, 1)), (120, .020, 72, (1, 1, 1)), (380, .030, 73, (1, 1, 1))]; G = tilt(P, N, am); ao = np.clip(o1 * (.35 + .65 * o2) * (.55 + .45 * o3) * (.75 + .25 * o4), .04, 1)
    return dict(color=np.clip(col, .008, .9).astype(F), ao=ao.astype(F), rough=np.clip(rough, .35, 1).astype(F), metal=(0 * one).astype(F), normal=G.astype(F), emit=np.clip(emit, 0, 1).astype(F))
