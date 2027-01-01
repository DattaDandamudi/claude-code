"""Row 4: four thin courses of 12.5 cm: pearls, faceted diamonds, twisted rope, small petals (top to bottom)."""
from carve import *
from row0_lotus import petal
def build(ppc=10.24):
    W = Patch(0, 0, 400, 50, ppc, 0.); y = W.Y; X_ = W.X
    def reed(yc, r, z, k=1.): W.H = np.maximum(W.H, np.where(np.abs(y - yc) < r, z + k * np.sqrt(np.clip(r * r - (y - yc) ** 2, 0, None)), -9).astype(F))
    def flat(y0, y1, z, bev=.25): d = np.minimum(y - y0, y1 - y); W.H = np.maximum(W.H, np.where(d > 0, z - .5 * (1 - smooth(0, bev, d)), -9).astype(F))
    for b in range(4): o = 37.5 - 12.5 * b; flat(o, o + .95, 2.7); flat(o + 11.55, o + 12.5, 2.7)
    # pearls strung between lens discs
    o = 37.5; c = o + 6.25; n = 40; p = 10.; flat(o + .95, o + 11.55, .3, .01); reed(o + 1.75, .42, 1.0); reed(o + 10.75, .42, 1.0); reed(c, .7, 1.0)
    xs = np.arange(-1, n + 1) * p + p / 2; j = np.random.default_rng(3).uniform(-1, 1, (n, 3)); idx = np.arange(-1, n + 1) % n
    W.balls(np.stack([xs + .12 * j[idx, 0], np.full(n + 2, c) + .1 * j[idx, 1]], 1), 3.75 + .07 * j[idx, 2], z=np.full(n + 2, .7), squash=1.05)
    for dx, r in ((-.62, 2.5), (.62, 2.5), (0, 3.0)):
        for x in np.arange(0, n + 1) * p: u = np.abs(X_ - x - dx) / .55; W.H = np.maximum(W.H, np.where((u < 1) & (np.abs(y - c) < r), .7 + np.sqrt(np.clip(r * r - (y - c) ** 2, 0, None)) * np.sqrt(np.clip(1 - u * u, 0, 1)) ** .5, -9).astype(F))
    # diamonds: cut pyramids, a four-petalled flower on every second one, half-diamonds in the margins
    o = 25.; c = o + 6.25; n = 32; p = 12.5; flat(o + .95, o + 11.55, .4, .01)
    fx = (X_ / p - np.floor(X_ / p) - .5) * p; k = np.floor(X_ / p).astype(int) % 2; fy = y - c; d = np.abs(fx) / 5.9 + np.abs(fy) / 5.1; h = .4 + 3.3 * np.clip(1 - d, 0, None) ** .92 * (d < 1) + .5 * smooth(1.0, .95, d)
    step = np.where(d > .74, np.clip((1 - d) / .26, 0, 1) * 0 + .4 + 1.1 * smooth(1, .93, d) - .55 * smooth(.80, .76, d), .75 + 3.6 * np.clip(.74 - d, 0, None))
    th = np.arctan2(fy, fx); rr = np.hypot(fx, fy); fl = .75 + np.where(rr < 3.4, 1.7 * np.sqrt(np.clip(1 - (rr / (2.15 + .95 * np.cos(4 * th))) ** 2, 0, 1)) * (1 - .35 * np.exp(-((np.abs(((th / (np.pi / 2) + .5) % 1) - .5) * rr) / .16) ** 2)), 0)
    inside = (np.abs(y - c) < 5.35); h2 = np.where(d < .74, np.where(k == 1, np.maximum(fl, np.where(rr < .85, 1.5 + np.sqrt(np.clip(.72 - rr ** 2, 0, None)), 0)), step), step); W.H = np.where(inside, np.maximum(W.H, h2), W.H).astype(F)
    gx = (X_ / p - np.round(X_ / p)) * p
    for s in (1, -1): ry = s * (y - c); dd = np.abs(gx) / 4.4 + (5.2 - ry) / 3.7; W.H = np.where(inside & (dd < 1), np.maximum(W.H, .4 + .9 * smooth(1, .9, dd) + 1.5 * np.clip(.72 - dd, 0, None)), W.H).astype(F)
    W.balls(np.stack([np.repeat(np.arange(n + 1) * p, 1), np.full(n + 1, c)], 1), .85, z=np.full(n + 1, .75))
    # rope: three plies, each spun from fine strands, tied every 50 cm
    o = 12.5; c = o + 6.25; R = 4.5; n = 40; per = 400 / n; t = np.clip((y - c) / R, -1, 1); a = np.arcsin(t); ph = X_ / per - a / np.pi * 1.0; f = ph - np.floor(ph); prof = np.sqrt(np.clip(1 - (2 * f - 1) ** 2, 0, 1)); strands = np.abs(np.sin(np.pi * (f * 7 + X_ / per * 1.0)))
    body = np.cos(a) * (2.6 + 1.7 * prof - .22 * (1 - strands) ** 2 * prof) + .4; W.H = np.where(np.abs(y - c) < R * .999, np.maximum(W.H, body), W.H).astype(F); flat(o + .95, o + 11.55, .25, .01)
    # small petals over a back rank
    o = 0.; n = 50; p = 8.; flat(o + .95, o + 11.55, .3, .01)
    for i in range(-1, n + 1): petal(W, (i + .5) * p, o + 11.2, p * .86, 9.8, .5, .7, -1, .6, 0, 40 + i % n, bulge=.6, vein=.08)
    for i in range(-1, n + 1): petal(W, i * p, o + 11.6, p * 1.0, 10.1, 1.0, 1.2, -1, 1.3, 0, 90 + i % n, bulge=1.15, vein=.09)
    reed(o + 11.3, .55, 2.9); return W.H
