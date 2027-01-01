"""Row 5: hamsa-pankti, eight geese walking +X, each with its own neck, burden, wing and scrolled tail. 400 x 50 cm."""
from carve import *
from flora import *

def goose(v):
    pt = Patch(-32, 0, 34, 50); g = Sdf(); y0 = 2.4; dy = v.get('dy', 0); by = 19.6 + dy; z = 1.2
    far, near = v['legs']
    for i, (hx, kx, ky, fx, fy) in enumerate((far, near)):
        zz = .2 if i == 0 else 2.2; g.group(.7, 1.6); g.stroke([(hx, by - 3.5, zz), (kx, ky + 3.0, zz), (kx, ky, zz), ((kx + fx) / 2 - .5, (ky + fy) / 2 + y0 / 2, zz), (fx, fy + y0 + .9, zz)], [3.2, 1.75, .95, .62, .72], name='leg'); g.ell((kx - .1, ky - .1, zz + .1), .92, name='leg')
        for a in (-16, 4, 24): g.group(.35, .3); g.stroke([(fx, fy + y0 + 1.0, zz), (fx + 2.2, fy + y0 + .75 + a * .012, zz + a * .02), (fx + 4.3, fy + y0 + .45, zz + a * .055)], [.72, .55, .42], name='foot')
        g.group(.3, .3); g.box((fx + 2.0, fy + y0 + .42, zz), (2.1, .38, 1.3), .3, name='foot'); g.stroke([(fx, fy + y0 + 1.0, zz), (fx - 1.6, fy + y0 + .6, zz)], [.5, .3], name='foot')
        for k in range(3): g.group(.1, .1); g.ell((np.interp(k, [0, 2], [kx * .25 + fx * .75, fx]), np.interp(k, [0, 2], [(ky + .4) * .25 + (fy + y0 + 1) * .75, fy + y0 + 1.4]) + .5, zz), (1.05, .3, 1.05), name='ring')
    g.group(3.2, 1.6); t = v.get('tilt', 0); R = lambda a, b: (a * np.cos(np.radians(t)) - b * np.sin(np.radians(t)), by + a * np.sin(np.radians(t)) + b * np.cos(np.radians(t)))
    g.ell((*R(-1, 0), z), (10.0, 7.2, 4.6), rz=t, name='body').ell((*R(5.0, .8), z + .4), (6.6, 7.0, 4.6), rz=t + 20, name='body').ell((*R(-8.5, 1.6), z - .2), (5.6, 4.4, 3.4), rz=t - 14, name='body')
    nk = v['neck']; g.group(2.0, 2.6); g.stroke([(*R(6.5, 3.0), z + .9)] + [(a, b + dy, c) for a, b, c in nk], np.interp(np.linspace(0, 1, len(nk) + 1), [0, .3, .65, 1], [4.6, 3.0, 2.0, 1.75]), n=56, name='neck')
    hx, hy, hz = nk[-1]; hy += dy; ha = v['ha']; f = v.get('hf', 1); c, s = np.cos(np.radians(ha)), np.sin(np.radians(ha)); H_ = lambda a, b, e=0: (hx + f * a * c - b * s, hy + f * a * s * 1. + b * c, hz + e)
    g.group(1.0, 1.4); g.ell(H_(.7, .35), (2.9, 2.25, 2.1), rz=ha * f if f > 0 else ha, name='head').ell(H_(-.5, 1.0), (2.0, 1.7, 1.8), name='head').ell(H_(1.5, -.55, .1), (2.0, 1.4, 1.8), name='head')
    g.group(.25, .35); g.stroke([H_(2.7, .35, .1), H_(4.6, .15, .2), H_(6.2, -.25, .3), H_(6.9, -.65, .3)], [1.55, 1.2, 1.05, .85], name='beak').group(.2, .1).stroke([H_(2.6, -.85, .1), H_(4.4, -1.15, .1), H_(5.8, -1.5, .1)], [1.0, .72, .55], name='beak')
    pt.sdf(g); body = g.mask('body') | (g.mask('neck'))
    # beak line, nostril, eye with a jewelled lid, crest
    pt.engrave([H_(2.0, -.45)[:2], H_(4.4, -.55)[:2], H_(6.4, -1.15)[:2]], .2, .4); pt.engrave([H_(2.55, 1.6)[:2], H_(2.95, .5)[:2], H_(2.6, -.6)[:2]], .2, .25); pt.balls([H_(3.7, .45)[:2]], .2, sub=True, lift=.3)
    e = H_(1.05, .75)[:2]; pt.balls([e], .42, .15); a_ = np.linspace(0, 2 * np.pi, 30); pt.tube([(e[0] + .70 * np.cos(q), e[1] + .52 * np.sin(q)) for q in a_], .15, .2, spline_=False); pt.balls([e], .13, sub=True, lift=1.0)
    for i in range(3): lobe(pt, *H_(-1.0 - i * .5, 1.9 - i * .55)[:2], (120 + i * 16) if f > 0 else (60 - i * 16), 3.4 - i * .5, .62, hz + .5, hz + .9, (52 if f > 0 else -52), 2)
    # breast scales run back from the throat; neck gets finer ones; a collar divides them
    X_, Y_ = pt.X, pt.Y; sc = Patch(-32, 0, 34, 50); m = body & (X_ > -7) & (pt.H > 1.0); hn = pt.H.copy(); scales(pt, g.mask('body') & (pt.H > .8) | (g.mask('neck') & (Y_ < R(9, 8)[1])), 200 + t, 1.75, .30)
    scales(pt, g.mask('neck') & (Y_ >= R(9, 8)[1]), -90 if f > 0 else -90, 1.15, .18)
    np_ = spline([R(6.5, 3)] + [(a, b + dy) for a, b, _ in nk], 100); q = np_[26]; d = np_[28] - np_[24]; d /= np.linalg.norm(d); nn = np.array([-d[1], d[0]])
    for o, r in ((-.8, .3), (.8, .3)): pt.tube([q + d * o + nn * 3.9, q + d * (o - .5), q + d * o - nn * 3.9], r, .25)
    pt.beads([q + nn * 3.7, q - d * .4, q - nn * 3.7], .42, 1.05, .3); pt.balls([q - d * 2.0 + nn * k * 1.6 for k in (-1.4, -.5, .5, 1.4)], .5, .3)
    # scrolled tail: plumes that climb behind the back and roll over
    tl = Patch(-32, 0, 34, 50); bx, byy = R(-11.5, 2.6)
    for i, (a, L_, w, tr) in enumerate(v['tail']):
        n = 26; u = np.linspace(0, 1, n); th = np.radians(a) - np.radians(tr) * u ** 2.1; P = np.array([bx + 2.5, byy - .5]) + np.cumsum(np.stack([np.cos(th), np.sin(th)], 1) * L_ / n, 0); ribbon(tl, P, [w * .5, w * .8, w, w * .9, w * .62, w * .3], [1.0 + .35 * i, 1.6 + .35 * i, 2.0 + .3 * i, 2.4 + .3 * i, 2.8 + .3 * i], ridges=4, depth=.24); tl.balls([P[-1]], w * .52, z=[2.7 + .3 * i])
        N = frame(P)
        for j in range(3, 20, 3): sd_ = -1 if tr < 0 else 1; lobe(tl, *(P[j] + N[j] * w * .7 * sd_), np.degrees(th[j]) + 55 * sd_, w * 1.7 * (1 - j / 40), w * .42, 1.2 + .3 * i, 1.9 + .3 * i, -60 * sd_, 2)
    pt.add(tl.H)
    # wing: scapular scales, two ranks of coverts, long primaries crossing the tail
    wg = Patch(-32, 0, 34, 50); raise_ = v.get('wing', 0); sx, sy = R(5.0, 4.4); zt = 5.4
    for i in range(7): u = i / 6; feather(wg, sx - 5.5 - 1.2 * u, sy + .4 - 5.4 * u, 176 + t + raise_ - 5 * u, 16.5 - 5.0 * u, 1.35, zt - .5 + .09 * i, zt - 2.4, -12 + 10 * u + raise_ * .3, blunt=.25)
    for i in range(8): u = i / 7; feather(wg, sx - 1.5 - 1.8 * np.sin(u * 3), sy + 1.3 - 7.6 * u, 184 + t + raise_ - 12 * u, 9.0 - 1.6 * u, 1.25, zt + .15 + .05 * i, zt - .3, -8)
    for i in range(8): u = i / 7; feather(wg, sx + 3.7 - 1.0 * np.abs(u - .4), sy + 1.4 - 8.4 * u, 190 + t + raise_ - 16 * u, 7.4, 1.15, zt + .45 + .05 * i, zt + .35, -6)
    b_ = Sdf(); b_.group(.8); b_.stroke([(sx - 4, sy + 1.9, zt - .6), (sx + 1.4, sy + 1.6, zt), (sx + 4.0, sy - 1.6, zt + .1), (sx + 3.9, sy - 5.4, zt + .1), (sx + 1.6, sy - 8.2, zt - .5)], [.7, 1.35, 1.65, 1.4, .7], name='sh'); wg.sdf(b_); wg.beads([(sx - 2, sy + 1.7), (sx + 1.6, sy + 1.4), (sx + 3.9, sy - 1.7), (sx + 3.4, sy - 5.2)], .36, 1.1, .3)
    blossom(wg, sx + 1.7, sy - 3.2, 2.8, zt + 1.15, 7, 1, rise=.55)
    keep = (wg.H > -1e5); pt.H = np.where(keep & ~(g.mask('neck') & (pt.H > wg.H + .6)), np.maximum(wg.H, pt.H - 2.6), pt.H).astype(F)
    # what it carries
    k = v.get('carry'); bk = H_(6.0, -1.0)
    if k == 'bud': st = [bk[:2], (bk[0] + 1.4, bk[1] - 4), (bk[0] + .4, bk[1] - 9), (bk[0] + 1.6, bk[1] - 13)]; ribbon(pt, st, [.42, .38, .4], [hz, hz - .6, hz - 1.0], ridges=0, dome=1.); bud(pt, bk[0] + 1.5, bk[1] - 12.6, -84, 6.2, hz - 2.0); lobe(pt, bk[0] + 1.0, bk[1] - 5.2, -30, 4.2, .9, hz - 1.2, hz - .4, 70)
    elif k == 'pearls': pt.beads([bk[:2], (bk[0] + .8, bk[1] - 4), (bk[0] + .2, bk[1] - 9.5)], .62, 1.02, z_ if False else .3) if pt.z([(bk[0] + .6, bk[1] - 4)])[0] > -1e5 else [pt.balls([(bk[0] + .25 * np.sin(j * .7), bk[1] - .4 - j * 1.32)], .66, z=[hz - .3 - j * .1]) for j in range(8)]; blossom(pt, bk[0] + .1, bk[1] - 12.6, 2.7, hz - 1.8, 6, 1, rise=.6)
    elif k == 'leaf': leaf(pt, [bk[:2], (bk[0] + 2.4, bk[1] + 1.6), (bk[0] + 4.4, bk[1] + 5.4), (bk[0] + 4.0, bk[1] + 9.4)], 3.4, hz - 1.2, hz - .6, 4)
    elif k == 'scroll': P = curl((bk[0] + 2.6, bk[1] - 5.4), 4.4, 100, 1.35, -1); ribbon(pt, np.vstack([[bk[:2]], P]), [.45, .6, .62, .5, .4], [hz - .2, hz - .8, hz - 1.0, hz - .4], ridges=2, dome=.9); pt.balls([(bk[0] + 2.6, bk[1] - 5.4)], 1.0, z=[hz - .5]); [lobe(pt, *P[j], 100 - j * 12, 3.0, .7, hz - 1.6, hz - .9, -50) for j in (6, 12, 18)]
    return pt
L1 = ((-2.5, -5.0, 9.6, -7.6, 1.6), (2.2, 4.6, 9.0, 5.4, 0)); L2 = ((2.6, 5.2, 9.8, 7.4, .3), (-2.4, -3.0, 8.8, -5.2, 0)); L3 = ((-1.0, 1.0, 9.2, .2, 0), (1.6, 4.8, 10.4, 6.0, 1.8)); L4 = ((3.0, 4.8, 9.6, 4.0, 0), (-2.0, -4.6, 9.4, -7.6, 1.3))
T1 = [(150, 20, 1.9, 190), (128, 25, 2.1, 205), (106, 23, 2.0, 215)]; T2 = [(158, 17, 1.8, -150), (136, 24, 2.2, 200), (112, 27, 2.1, 185), (92, 19, 1.7, 215)]; T3 = [(166, 17, 1.7, 175), (146, 24, 2.0, 215), (124, 28, 2.2, 230)]; T4 = [(140, 26, 2.3, 235), (112, 26, 2.2, 190), (160, 17, 1.8, -170)]
GEESE = [
    dict(legs=L1, neck=[(11.8, 27.0, 2.6), (11.4, 32.6, 2.8), (9.6, 37.0, 3.0), (12.0, 41.0, 3.2)], ha=-4, tail=T1, carry='bud'),
    dict(legs=L2, neck=[(12.4, 25.5, 2.6), (15.6, 28.2, 2.8), (17.2, 24.0, 3.2), (17.4, 18.6, 3.4)], ha=-58, tail=T2, carry=None, tilt=-3, wing=7),                       # grazing
    dict(legs=L3, neck=[(12.6, 26.6, 2.6), (14.0, 32.0, 2.8), (10.4, 36.8, 3.2), (4.4, 38.8, 3.6)], ha=6, hf=-1, tail=T3, carry='leaf', wing=0),                  # looking back
    dict(legs=L4, neck=[(12.2, 26.0, 2.6), (14.6, 31.0, 2.8), (13.0, 36.0, 3.0), (14.4, 40.0, 3.2)], ha=8, tail=T4, carry='pearls', wing=-9),
    dict(legs=L2, neck=[(12.0, 26.0, 2.6), (16.0, 29.6, 2.8), (17.6, 34.4, 3.0), (19.0, 38.0, 3.2)], ha=24, tail=T1, carry=None, tilt=4, wing=-30),               # calling
    dict(legs=L1, neck=[(12.6, 27.0, 2.8), (12.0, 32.0, 3.6), (6.6, 32.8, 5.2), (2.6, 29.4, 6.2)], ha=52, hf=-1, tail=T2, carry=None),                             # preening
    dict(legs=L4, neck=[(12.0, 26.5, 2.6), (13.6, 32.0, 2.8), (11.6, 37.0, 3.0), (13.6, 41.2, 3.2)], ha=-14, tail=T3, carry='scroll'),
    dict(legs=L3, neck=[(12.4, 26.4, 2.6), (14.4, 30.6, 2.8), (12.6, 35.0, 3.0), (14.6, 38.8, 3.2)], ha=-26, tail=T4, carry='bud', dy=-.6)]
def build(ppc=10.24):
    H = np.zeros((int(50 * ppc), int(400 * ppc)), F)
    for i, v in enumerate(GEESE): p = goose(v); p.H = np.where(p.Y < 2.3, -1e6, p.H).astype(F); blit(H, p, 25 + 50 * i)
    return H
