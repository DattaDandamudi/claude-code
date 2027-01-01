"""Bronze that has stood in a temple for a thousand years and then been lit from within: dark oxide, gilding worn to the metal, verdigris where water sat, polished joints, soot over the furnace, black polished stone, steel edges."""
import numpy as np
from clay import F, fbm_arr, ss
from cfg import *
import yantra as Y
A = lambda *c: np.array(c, F)
def nz(P, f, o, s, q=(1, 1, 1)): return .5 + .75 * fbm_arr((P * np.array(q, F)).astype(F), f, o, s).astype(F)
def paint(n, P, N, oc, cu):
    k = 1500000; L = [chunk(n, P[i:i + k], N[i:i + k], [o[i:i + k] for o in oc], cu[i:i + k]) for i in range(0, len(P), k)]; return {q: np.concatenate([a[q] for a in L]) for q in L[0]}
def tilt(P, N, amps):
    for f, a, s, q in amps:
        e = .35 / f; b = nz(P, f, 3, s, q); g = np.stack([nz(P + np.eye(3, dtype=F)[k] * F(e), f, 3, s, q) - b for k in range(3)], 1) * (a / .35); N = N - g + N * (g * N).sum(1, keepdims=True)
    return N / np.linalg.norm(N, axis=1, keepdims=True)
def scratches(P, N, f, s, w=.06):
    """long straight marks in a few directions, as thin ridges of a stretched noise"""
    r = 0
    for i, d in enumerate(((1, .4, .2), (-.3, 1, .5), (.2, -.6, 1))):
        d = np.array(d, F); d /= np.linalg.norm(d); t = P @ d; q = P - t[:, None] * d * .965; v = np.abs(fbm_arr(q.astype(F), f, 2, s + i)); r = np.maximum(r, ss(w, 0, v) * ss(.45, .62, nz(P, f * .12, 2, s + 9 + i)))
    return r
def chunk(n, P, N, oc, cu):
    o1, o2, o3, o4 = oc; lim = n in ('upper_arm', 'forearm', 'palm', 'pauldron'); mix = lambda a, b, t: a + (b - a) * (t[:, None] if np.ndim(t) else t); one = np.ones(len(P), F)
    big, mid, fine, spk = nz(P, 1.7, 4, 1), nz(P, 7, 4, 2), nz(P, 40, 3, 3), nz(P, 190, 2, 4); stre = nz(P, 6, 4, 12, (1, 1, 1) if lim else (2.2, .22, 2.2)); cav = ss(.22, .80, 1.15 * (1 - (o1 * .45 + o2 * .55)) + .22 * (mid - .5)); edge = ss(.10, .42, cu + .22 * (fine - .5)); hi = ss(.03, .22, cu + .10 * (mid - .5)); lowf = ss(.12, .7, 1 - o3 * .8 - o2 * .2)
    # dark, handled bronze
    col = mix(A(.185, .112, .056), A(.300, .186, .090), ss(.25, .8, big * .6 + mid * .4)); col = mix(col, A(.092, .055, .034), ss(.32, .75, stre) * .72); rough = .40 + .16 * (mid - .5) + .10 * (fine - .5); metal = one * .97
    worn = np.clip(edge * (.55 + .6 * big), 0, 1); col = mix(col, A(.70, .475, .235), worn * .85); rough = rough - .12 * worn
    # mercury gilding, thickest on the sacred parts, rubbed away on what was touched and struck
    g = dict(head=1., halo=.62, chest=.55, door=.60, sash=.52, skirt=.50, tasset=.50, pauldron=.62, knee=.62, upper_arm=.50, forearm=.50, palm=.45, thigh=.50, shin=.50, foot=.42, toes=.25, shield=.60, weapon=.50, waist=.25).get(n, .2)
    raise_ = ss(.0, .16, cu + .06 * (mid - .5)) * ss(.25, .7, o3); flat = 0.
    if n == 'head':
        face = ss(.02, .10, P[:, 2]) * ss(4.625, 4.600, P[:, 1]) * ss(.262, .235, np.abs(P[:, 0])); rub = ss(.56, .78, nz(P, 9, 5, 31) * .65 + big * .35) * (1 - .0 * face); hair = ss(.06, .0, P[:, 2]) * ss(4.64, 4.60, P[:, 1]) * ss(.23, .20, np.abs(P[:, 0]) * .9); gild = np.maximum(face * (1 - .75 * rub), (1 - face) * (.25 + .75 * raise_) * (1 - hair * .9)); col = mix(col, A(.045, .040, .042), hair * .75)
    else: gild = g * raise_ * ss(.72, .42, mid) * 1.25 + g * .22 * ss(.5, .75, big)
    gild = np.clip(gild, 0, 1) * (1 - .85 * cav); gold = mix(A(.90, .600, .245), A(.66, .400, .165), ss(.35, .75, fine * .5 + mid * .5)); col = mix(col, gold, gild); rough = rough * (1 - gild) + (.27 + .13 * mid + .08 * (fine - .5)) * gild
    # iron bones inside the limbs, brass gears, greased
    iron, gear = None, None; J_ = Y.j
    def rad(a, ax): d = P - a.astype(F); d = d - (d @ ax.astype(F))[:, None] * ax.astype(F); return np.linalg.norm(d, axis=1)
    X, Yv = Y.X, Y.Y_; D = np.array([0, -1., 0])
    if n == 'upper_arm': r = rad(J_['upper_arm'], X); t = P[:, 0] - F(J_['upper_arm'][0]); iron = ss(.118, .108, r) * (t > .15) + ss(.165, .150, r) * (t > .10) * (t < .232); gear = ss(.215, .207, np.linalg.norm(P - J_['upper_arm'].astype(F), axis=1))
    elif n == 'forearm': r = rad(J_['forearm'], X); t = P[:, 0] - F(J_['forearm'][0]); gear = ss(.20, .17, t); iron = ss(.185, .175, t) * ss(.17, .19, t + .02) + (r < .096) * (t > .17)
    elif n == 'thigh': r = rad(J_['thigh'], D); t = F(J_['thigh'][1]) - P[:, 1]; iron = ss(.130, .118, r) * (t > .15); gear = ss(.215, .207, np.linalg.norm(P - J_['thigh'].astype(F), axis=1))
    elif n == 'shin': t = F(J_['shin'][1]) - P[:, 1]; gear = ss(.19, .175, t) * (rad(J_['shin'], X) < .185); iron = ss(-.155, -.175, P[:, 2]) * (t < .42) * ss(.20, .17, t) + (rad(J_['shin'], D) < .104) * (t > .17)
    elif n == 'neck': iron = ss(.170, .160, np.hypot(P[:, 0], P[:, 2] + .022))
    elif n == 'waist': gear = ss(2.870, 2.862, P[:, 1])
    elif n in ('foot', 'palm'): c = J_['foot' if n == 'foot' else 'hand'].astype(F); gear = ss(.008, .0, np.linalg.norm(P - c, axis=1) - F(.124 if n == 'foot' else .100))
    elif n == 'halo': gear = ss(.435, .445, np.hypot(P[:, 0], P[:, 1] - 4.545)) * .7
    elif n == 'shield': iron = ss(-.030, -.045, P[:, 2])
    elif n == 'chest': d = np.minimum(np.linalg.norm(P - J_['upper_arm'].astype(F), axis=1), np.linalg.norm(P - (J_['upper_arm'] * [-1, 1, 1]).astype(F), axis=1)); iron = ss(.236, .230, d)
    if iron is not None: i = np.clip(iron, 0, 1).astype(F); col = mix(col, mix(A(.105, .100, .100), A(.30, .29, .28), edge), i); rough = rough * (1 - i) + (.46 + .2 * (mid - .5) - .12 * edge) * i; rust = i * ss(.55, .75, mid + .3 * cav); col = mix(col, A(.115, .048, .020), rust * .7); rough = rough + .25 * rust; metal = metal * (1 - .55 * rust)
    if gear is not None: i = np.clip(gear, 0, 1).astype(F); col = mix(col, mix(A(.52, .365, .150), A(.80, .600, .300), edge), i); rough = rough * (1 - i) + (.24 + .10 * (fine - .5) + .10 * mid) * i; gr = i * ss(.30, .85, cav + .25 * (mid - .5)); col = mix(col, A(.018, .014, .010), gr * .92); rough = rough * (1 - gr) + .30 * gr; metal = metal * (1 - gr)
    # black stone, polished: shoulder and knee domes, the drum of the belly
    st = None
    if n in ('pauldron', 'knee'):
        if n == 'pauldron': c = J_['upper_arm'] + np.array([.075, .035, .03]); nn = Y.unit(np.array([.05, .78, .62])); R = Y.frame(nn, Y.unit(np.array([-1, .05, .05]))); rr = np.array([.355, .345, .345])
        else: nn = Y.unit(np.array([0, .10, 1.])); R = Y.frame(nn); c = J_['shin'] + np.array([0, .01, 0]); rr = np.array([.215, .270, .250])
        q = np.linalg.norm((P - c.astype(F)) @ R.astype(F) / rr.astype(F), axis=1); st = ss(1.022, 1.010, q) * ss(.02, .07, (P - c.astype(F)) @ nn.astype(F) - (.0 if n == 'pauldron' else .07))
    elif n == 'belly': st = ss(.06, .02, cu) * ss(2.998, 3.006, P[:, 1]) * ss(3.156, 3.148, P[:, 1])
    if st is not None: v = ss(.06, .0, np.abs(nz(P, 5, 4, 41) - .5)) * ss(.45, .7, big); col = mix(col, mix(A(.022, .023, .026), A(.16, .15, .135), v * .6 + .12 * ss(.7, .9, spk)), st); rough = rough * (1 - st) + (.26 + .22 * ss(.4, .8, mid) + .1 * (fine - .5)) * st; metal = metal * (1 - st); gild = gild * (1 - st)
    # steel edge of the halberd
    if n == 'weapon':
        b = ss(1.20, 1.60, P[:, 1]) * ss(.40, .60, P[:, 2]) * ss(.032, .024, np.abs(P[:, 0])) ; sp = ss(2.66, 2.70, P[:, 1]); b = np.maximum(b * (np.hypot(P[:, 1] - 2.20, P[:, 2] - .33) > .33), sp).astype(F); rr = np.hypot((P[:, 1] - 2.2) / 1.02, P[:, 2] - .19); hon = np.maximum(ss(.645, .675, rr), sp * .6); wat = nz(P + .02 * np.stack([mid, fine, mid], 1), 16, 4, 51, (1, 3, 1)); col = mix(col, mix(mix(A(.16, .155, .15), A(.34, .33, .32), ss(.3, .7, wat)), A(.62, .61, .60), hon), b); rough = rough * (1 - b) + (.36 - .14 * hon + .12 * (wat - .5)) * b
        haft = ss(.050, .044, np.hypot(P[:, 0], P[:, 2])) * ss(1.62, 1.58, P[:, 1]); col = mix(col, A(.030, .012, .007), haft * .9); rough = rough * (1 - haft) + .34 * haft; metal = metal * (1 - haft); cord = ss(.46, .42, np.abs(P[:, 1] - .03)) * (np.hypot(P[:, 0], P[:, 2]) < .062); col = mix(col, A(.085, .022, .012), cord); rough = rough * (1 - cord) + .8 * cord; metal = metal * (1 - cord); gild = gild * (1 - b)
    # verdigris sits in the hollows and runs down
    vg = np.clip(ss(.15, .76, cav * .88 + .72 * (stre - .35) + .50 * (big - .5)) * (1 - .55 * gild), 0, 1); vg *= dict(head=.85, weapon=.7, neck=.6, belly=.4, waist=.5, door=.35, chest=.95, shield=1.).get(n, .95)
    if n == 'head':                                                                                # rain has run from the lids and the crown for a thousand monsoons
        run = ss(.52, .74, nz(P, 15, 4, 77, (1, .07, .5))) * ss(.30, .62, nz(P, 5, 3, 78)) * ss(3.98, 4.10, P[:, 1]) * ss(4.60, 4.50, P[:, 1]); vg = np.maximum(vg, face * run * .85); dk = face * ss(.50, .80, nz(P, 22, 5, 79) * .5 + mid * .5) * .45; col = mix(col, A(.150, .085, .040), dk); rough = rough + .22 * dk
    if gear is not None: vg *= 1 - .9 * np.clip(gear, 0, 1)
    if st is not None: vg *= 1 - .8 * st
    col = mix(col, mix(A(.060, .135, .112), A(.170, .300, .245), ss(.3, .8, fine * .6 + spk * .4)), vg * .82); metal = metal * (1 - .88 * vg); rough = rough + (.80 - rough) * vg
    # black grime in every recess, dust on top
    gm = ss(.36, .92, cav) * (1 - vg * .6); col = mix(col, A(.020, .016, .012), gm * .86); rough = rough + (.72 - rough) * gm * .8; metal = metal * (1 - .5 * gm)
    if n != 'weapon' and not lim: du = ss(.45, .95, N[:, 1] + .3 * (mid - .5)) * ss(.2, .8, o4) * .42; col = mix(col, A(.19, .155, .115), du); rough = rough + (.85 - rough) * du; metal = metal * (1 - .8 * du)
    # soot and heat around the fire
    if n in ('chest', 'door', 'head', 'neck', 'belly'):
        fc = np.array([0, Y.FC[1], .56], F); d = np.linalg.norm((P - fc) * np.array([1, .72 if n != 'belly' else 1, 1], F), axis=1); up = ss(-.25, .35, P[:, 1] - fc[1]); so = ss(.62, .30, d + .16 * (mid - .5)) * (.30 + .70 * up) * ss(.05, .30, P[:, 2]); inner = ss(.305, .300, np.hypot(P[:, 0], P[:, 1] - fc[1])) * ss(.1, .3, P[:, 2]) if n == 'chest' else 0 * so
        ht = ss(.40, .33, d) * (1 - inner) * ss(.3, .5, P[:, 2]); tint = mix(A(.42, .20, .10), A(.16, .13, .26), ss(.35, .65, mid + .6 * (d - .36) * 6)); col = mix(col, col * .45 + tint * .55, ht * .55); so = np.clip(so * (.45 + .9 * cav) + inner, 0, 1) * (.45 if n == 'head' else .85); col = mix(col, A(.012, .010, .009), so); rough = rough + (.86 - rough) * so; metal = metal * (1 - .75 * so)
        if n == 'chest':
            for s in (1, -1): e = np.array([s * .44, 4.24, -.61], F); dv = np.linalg.norm(P - e, axis=1); so = ss(.22, .08, dv + .05 * (mid - .5)); col = mix(col, A(.014, .012, .011), so * .85); rough = rough + (.85 - rough) * so; metal = metal * (1 - .7 * so)
    sc = scratches(P, N, 26, 61) * (.9 if n in ('shield', 'weapon', 'forearm', 'shin') else .45) * (1 - vg) * (1 - (0 if st is None else st * .6)); col = mix(col, A(.66, .46, .24), sc * .45 * metal); rough = rough + .06 * sc
    amps = [(22, .020, 71, (1, 1, 1)), (85, .030, 72, (1, 1, 1)), (300, .040, 73, (1, 1, 1))] if n != 'head' else [(14, .008, 71, (1, 1, 1)), (90, .014, 72, (1, 1, 1)), (300, .022, 73, (1, 1, 1))]; G = tilt(P, N, amps); G2 = tilt(P, N, [(240, .16, 75, (1, 1, 1))]); q = np.clip(vg + gm * .5, 0, 1)[:, None]; G = G * (1 - q) + G2 * q; G /= np.linalg.norm(G, axis=1, keepdims=True)
    ao = np.clip(o1 * (.40 + .60 * o2) * (.55 + .45 * o3) * (.75 + .25 * o4), .04, 1); return dict(color=np.clip(col, .004, .98).astype(F), ao=ao.astype(F), rough=np.clip(rough, .14, .95).astype(F), metal=np.clip(metal, 0, 1).astype(F), normal=G.astype(F))
