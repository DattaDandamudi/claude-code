"""kirtimukha_panel: the face of glory, 3 x 3 x 0.6 m. No lower jaw, garlands of pearls pour from the mouth, foliage flames all round."""
from beast import *


def sculpt(h=.016):
    v = Vol((-1.52, -.02, -.32), (1.52, 3.02, .34), h); T = np.linspace; zb = -.10                                       # face of the slab
    v.box((0, 1.5, -.20), (1.5, 1.5, .10), rd=.02); fr = lambda d, w, z, r=.02: [v.box(c, hs, rd=r, k=.004) for c, hs in (((0, 3 - d, z), (1.5 - d + w, w, .06)), ((0, d, z), (1.5 - d + w, w, .06)), ((1.5 - d, 1.5, z), (w, 1.5 - d + w, .06)), ((-1.5 + d, 1.5, z), (w, 1.5 - d + w, .06)))]
    fr(.075, .070, -.07); fr(.045, .035, -.03); fr(.215, .022, -.09)
    b = np.arange(.15, 2.86, .0525); r = .0225
    for x0 in (-1.5 + .162, 1.5 - .162): v.balls(np.stack([0 * b + x0, b, 0 * b + zb + .012], 1), r, .003)
    b = np.arange(-1.29, 1.30, .0525)
    for y0 in (.162, 2.838): v.balls(np.stack([b, 0 * b + y0, 0 * b + zb + .012], 1), r, .003)
    v.box((0, 1.5, -.12), (1.26, 1.26, .012), rd=.004)
    C = np.array([0, 1.62, 0]); w = Vol((-1.3, .60, -.12), (1.3, 2.80, .74), h); L = Loc(w, C + (0, 0, .02), np.eye(3), .56); face(L, jaw=False)
    mane(L, [(1.03, .22, .155, .45), (1.24, -.02, .165, .75)], -126, 126, 1.0)
    # flames of foliage, each tongue rolled at its tip, climbing to a crest
    for i in range(9):
        for s in (1, -1):
            a = math.radians(9 + 114 * (i / 8) ** .95) * s; d = np.array([math.sin(a), math.cos(a), 0]); q = np.array([math.cos(a), -math.sin(a), 0]) * -s; R0, R1 = .70, 1.00 + .10 * math.cos(a) - .03 * (i % 2); z = -.03 + .03 * (i % 2)
            P = spline([d * R0, d * (R0 + .12) - q * .035, d * (R0 + .22) - q * .02, d * R1 + q * .05], 18) + C + (0, 0, z); lock(w, P, .088, .070, (0, 0, 1), k=.010, strands=2, taper=(.7, 1.1, .85, .55), curl=.062 * (1 if s > 0 else -1) * -1)
    for i in range(10):                                                                           # a second, lower fire behind the first
        for s in (1, -1):
            a = math.radians(2.5 + 117 * ((i + .5) / 9.2) ** .95) * s; d = np.array([math.sin(a), math.cos(a), 0]); q = np.array([math.cos(a), -math.sin(a), 0]) * -s; e = .05 * math.cos(a) + .02 * (i % 2); P = spline([d * .80, d * .98 - q * .02, d * (1.10 + e) + q * .02, d * (1.19 + e) + q * .075], 14) + C + (0, 0, -.075); P[:, 1] = np.minimum(P[:, 1], 2.745); lock(w, P, .060, .050, (0, 0, 1), k=.010, strands=2, taper=(.9, 1.1, .8, .08))
    lock(w, spline([C + (0, .72, .05), C + (0, .92, .06), C + (0, 1.13, .03)], 14), .12, .08, (0, 0, 1), k=.012, strands=3, taper=(.7, 1.1, .8, .05))
    v.add(w.squash(.60, -.10), k=.012)
    # a small sun of lotus above the crest, beneath the peak flame
    rosette(v, (0, 2.285, .045), (0, .12, 1), .10, petals=10); 
    def string(P, r): beads(v, P, r, cling=False, k=.004); v.stroke(P, r * .62, k=.006)                # pearls stay threaded, whatever the weather takes
    for s in (1, -1): v.stroke([(s * 1.06, 1.20, -.13), (s * 1.06, 1.20, -.01)], .075, k=.02); v.stroke([(s * 1.04, .56, -.13), (s * 1.04, .56, -.02)], .030, k=.02)
    # garlands: triple pearl strands swagged out of the mouth, held at the corners by lotuses, a bell at the centre
    for s in (1, -1):
        for j, (dy, xx, yy, rr) in enumerate(((0, 1.02, .98, .024), (.075, .97, .92, .028), (.155, .92, .87, .024))):
            P = spline([(s * .20, 1.37, .20), (s * .25, 1.24 - dy * .2, .27), (s * .33, 1.06 - dy * .6, .20), (s * .50, .80 - dy * .8, .06), (s * .76, .72 - dy * .75, .015), (s * xx, yy + .10 - dy * .45, .01), (s * (xx + .055), 1.18, .01)], 60); string(P, rr)
        rosette(v, (s * 1.06, 1.20, -.01), (s * .10, 0, 1), .135, petals=8)
        st = spline([(s * 1.06, 1.08, .0), (s * 1.08, .86, .0), (s * 1.04, .62, .0)], 20); string(st, .022); tassel(v, (s * 1.04, .59, .0), .19, .055, k=.008)
        P = spline([(s * .08, 1.37, .22), (s * .11, 1.24, .29), (s * .12, 1.0, .26), (s * .10, .78, .16), (0, .64, .10)], 40); string(P, .030); P = spline([(s * .15, 1.37, .20), (s * .19, 1.23, .27), (s * .22, .96, .22), (s * .18, .66, .10), (0, .48, .06)], 40); string(P, .026)
    bell(v, (0, .62, .06), .105, k=.008); v.balls([(0, .635, .08)], .045, .01); tassel(v, (0, .40, .05), .16, .042, k=.006)
    # creepers: a wave along the foot with a curl in every bay, a spray in each upper corner
    for s in (1, -1):
        x = T(.16, 1.17, 60); P = np.stack([s * x, .36 + .060 * np.sin((x - .16) * 2 * pi / .50), 0 * x - .092], 1); v.stroke(P, .024, .026, (0, 0, 1), k=.006)
        for i, xc in enumerate((.285, .535, .785, 1.035)):
            up = 1 if i % 2 else -1; c = np.array([s * xc, .36 + up * .030, -.088]); snail(v, c, .080, (0, 0, 1), (-s * .6, -up, 0), turns=1.7, flip=s * up, h=.30, k=.006)
            for a in (-.9, -.1, .7): d = unit(np.array([math.sin(a) * s, up * math.cos(a), 0])); q = np.array([d[1], -d[0], 0]) * s * up; o = c + d * .070; lock(v, spline([o, o + d * .040, o + d * .072 + q * .022], 8), .027, .022, (0, 0, 1), k=.005, strands=2, taper=(.7, 1, .8, .1))
        P = spline([(s * 1.20, 1.66, zb + .005), (s * 1.17, 2.05, zb + .005), (s * 1.10, 2.44, zb + .005), (s * .84, 2.66, zb + .005), (s * .52, 2.70, zb + .005)], 40); scroll(v, P, .019, k=.006, every=5, curl=.066, side=s)
    return v


def finish(v): v.blur(.004); v.weather(.0022, 8, 5, 8, chip=.008, chipf=1.9, chipt=.30); return v


if __name__ == '__main__': import run; run.main(sculpt, finish, ((0, 0), (35, 10)))
