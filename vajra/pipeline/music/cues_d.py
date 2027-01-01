"""The rain. Raga Megh and Miyan ki Malhar are heard for the first time here: the river theme, which fell back to Sa in every drought cue,
rises 'm R P | n D | N S'' through both nishads to the upper Sa. Then the credits song, and the stingers."""
from cues_c import *
OCEAN = 'VCSL/Membranophones/Other Membranophones/Ocean Drum/OceanDrum_Sus_%d_Mid.wav'
def rain(dur, seed=0):
    """fine rain: thousands of tiny drops, no recording"""
    r = rng(seed + 800); n = int(dur * SR); y = np.zeros((2, n)); 
    for c in range(2): imp = np.zeros(n); k = int(dur * 900); imp[r.integers(0, n, k)] = r.standard_normal(k) * r.exponential(1, k); y[c] = ss.sosfilt(sos_bp(2200, 9000, 1), imp) + .25 * ss.sosfilt(sos_bp(500, 1500, 1), imp) + .05 * ss.sosfilt(sos_bp(300, 5000, 1), r.standard_normal(n))
    return y / np.abs(y).std() * .03
def water(c, k, at, dur, g, env, sends=None):
    n = int(dur * SR); x = load(OCEAN % 1); L = x.shape[1]; o = np.stack([play_curve(np.ascontiguousarray(q), np.full(n, .8), .15 * L, .9 * L, .1 * L) for q in x]) ; o = eq(o / o.std() * .03, ('hp', 250), ('hs', 6000, -5)); y = rain(dur, 3) * .8 + o; c.put(k, y * np.interp(np.arange(n) / SR, *zip(*env)), at, g, sends or {})
def release():
    c = Cue('release', 'miyan', .8, 7, 18, loop=False, tail=7., seed=71, title='The rain'); k = 'full'; b = 7; w = warbank(); t_ = tabla(); p = pakhawaj(); sh = shakers()
    water(c, k, 0, 105, -7, [(0, 0), (4, .05), (16, .25), (33, .55), (48, .9), (56, 1), (88, .9), (97, .6), (105, 0)], {H: -14})
    c.put(k, tanpura('.P', 'miyan', 100.8, 5.6, 71), 0, -12, {H: -13})
    r = rng(9)
    for i in range(34): c.hit(k, jal(shz("S' R' m' P' n' S' P R".split()[r.integers(8)], 'megh', 1 if i % 3 else 0), 2., i), r.uniform(.5, 1) * 42 * (i / 34) ** .7 + .3, -15 + r.uniform(-4, 3), {H: -3}, r.uniform(-.8, .8))
    # 0-5: the upper Sa that the storm never reached; a flute; the first drops
    c.hit(k, bell(SA * 2, 10, 5, 1), 0, -13, {K: -5}, -.2); c.hit(k, np.stack([dundubhi()[0]] * 2), 0, -12, {K: -4})
    c.lead(k, bansuri, "S':6 -:1 | n:1 P:2 n:.5 P:.5 m:1 (m)R:2 | (m)R^:3 S:2.5 -:1.5 | .n:1 S:1 (m)R:2 m:1 P:2 | m:.5 P:.5 n:1 P:1 (m)R^:3 -:1 | R:.5 m:.5 P:1 n:1 S':4", 0, -3.5, {H: -5}, -.08, raga='megh')
    for i, (lo, v, h_) in enumerate([('.S', '.P', 'S'), ('.S', '.P', 'R'), ('.S', '.n', 'R'), ('.P', '.n', 'R'), ('.m', '.n', 'R'), ('.P', 'R', 'm')]):
        u = i * b; g = -17 + i * 1.3; c.pad(k, 'cb', '.S' if lo == '.S' else lo, u, b, g + 3, {H: -11}, .1, octave=0 if lo == '.S' else -1, vel=.35 + .05 * i, a=1.5, rel=2); c.pad(k, 'vc', lo, u, b, g + 2, {H: -9}, .3, vel=.35 + .05 * i, a=1.5, rel=2); c.pad(k, 'vla', v, u, b, g, {H: -8}, .1, vel=.35 + .04 * i, a=1.5, rel=2); c.pad(k, 'vln', h_, u, b, g, {H: -7}, -.3, octave=1, vel=.35 + .04 * i, a=1.8, rel=2)
    c.sing(k, 'S P', 21, 20, -14, {H: -3}, vel=.35, kind='ooh', a=3, rel=2)
    for u, g in ((14, -13), (31, -11), (38, -9)): c.hit(k, np.stack([dundubhi()[1]] * 2), u, g, {K: -3}, .2)
    c.swell(k, 'vlnT', 'P N', 35, 7, -12, {H: -7}, -.3, octave=0); cym(c, k, 42, 7, -11, {H: -8})
    # 6-9: the theme rises at last. Tabla, sarangi, veena
    A = "m R P | n D | N S' || S':2 n:1 | P:2 | m:1 P:1 || (m)g~:2 m:1 | R:2 | S:2 || .n:.5 .D:.5 .N:1 S:1 | R:2 | m:1 P:1"
    c.lead(k, sarangi, A, 42, -.5, {H: -7}, .1); c.lead(k, bansuri, "-:3 | -:2 | -:2 || -:1 S':1 R':1 | n:1 S':3 || -:3 | (m)R^:3 S:1 || -:7", 42, -8, {H: -5}, -.2, hist=False, raga='megh')
    for i in range(4): c.drum(k, t_, ['Tin . Tin . Na Te? Dhin . Na . Dhin . Na Te?', 'Tin . Tin Na? Na Te? Dhin . Na Ti? Dhin Dhin? Na Na?'][i % 2], (6 + i) * b, .5, 1, -6, {H: -11}, -.15, .005); c.drum(k, w, 'DUM . . . . . Dum . . . Dum . . .', (6 + i) * b, .5, 1, -11, {H: -8}); c.drum(k, sh, 'Ch . . . . . Gh . . . Gh . . .', (6 + i) * b, .5, 1, -18, {H: -9}, .4)
    arp = ["S P R' P S' P", "m S' D S' m D", 'n m R m n m', 'S P R P S P']
    CH = [("S P S'", "m D S'", '.S', '.m'), ("m n R'", "S P S'", '.n', '.S'), ("g P n", "m D S'", '.g', '.m'), ("m D S'", "P N R'", '.m', '.P')]
    for i, (a_, b_, la, lb) in enumerate(CH):
        for (ch, lo, u, d) in ((a_, la, 0, 3), (b_, lb, 3, 4)):
            u += (6 + i) * b; v = ch.split(); c.pad(k, 'vc', lo, u, d, -11, {H: -10}, .3, vel=.55, a=.3, rel=.7); c.pad(k, 'cb', lo, u, d, -11, {H: -11}, .1, octave=0 if lo in ('.S',) else -1, vel=.55, a=.3, rel=.7) if lo != '.S' else c.pad(k, 'cb', lo, u, d, -11, {H: -11}, .1, vel=.55, a=.3, rel=.7)
            c.pad(k, 'vla', v[0] + ' ' + v[1], u, d, -14, {H: -9}, .1, vel=.5, a=.4, rel=.7); c.pad(k, 'vln', v[2], u, d, -14, {H: -8}, -.3, vel=.45, a=.4, rel=.7); c.pad(k, 'hn', v[1], u, d, -17, {H: -6}, -.3, vel=.4, a=.5, rel=.7)
    c.swell(k, 'vln', "N R'", 66, 4, -10, {H: -7}, -.3); c.swell(k, 'hn', "P N", 66, 4, -10, {H: -7}, -.3); cym(c, k, 70, 8, -7, {H: -8}); c.drum(k, p, 'Ti Ta Ka Ta Ge Ti Ge Na Ti! Ta Ka! Ta Ge! Ti Ge! Na', 66, .25, 1, -7, {H: -10})
    # 10-15: everyone who was ever thirsty
    T = "m R P | n D | N S' || S':1 R':2 | n:2 | S':2 || R':2 S':1 | n:1 D:1 | N:1 S':1 || n:1 P:2 | m:1 P:1 | R:2 || S:1 R:1 m:1 | P:1 n:1 | D:.5 N:.5 S':1 || S':7"
    c.line(k, 'vln', T, 70, -3.5, {H: -7}, -.22, vel=.85, a=.1); c.line(k, 'vln', T, 70, -6.5, {H: -6}, -.3, octave=1, vel=.8, a=.1); c.line(k, 'vla', T, 70, -7.5, {H: -8}, .12, vel=.85, a=.1); c.line(k, 'hn', T, 70, -7, {H: -6}, -.3, octave=0, vel=.8, a=.08); c.lead(k, voice, T, 70, -3.5, {H: -4}, 0, octave=0, n_sing=5); c.lead(k, shehnai, T, 70, -11, {H: -5}, .2, octave=0, hist=False)
    TC = [("S P S'", '.S', 3), ("m D S'", '.m', 4), ("m n R'", '.n', 3), ("S P S'", '.S', 4), ("m D S'", '.m', 3), ("P N R'", '.P', 4), ("m n R'", '.n', 3), ("m D S'", '.m', 4), ("g P n", '.g', 3), ("P N R'", '.P', 4), ("S P S' R'", '.S', 7)]; u = 70
    for j, (ch, lo, d) in enumerate(TC):
        g = min(0, -2 + j * .25); v = ch.split(); c.sing(k, ch, u, d, -5 + g, {H: -5}, vel=.9, a=.12, rel=.9); c.sing(k, v[0] + ' ' + v[1], u, d, -9 + g, {H: -6}, octave=-1, vel=.9, a=.12, rel=.9); c.pad(k, 'tbn', lo + ' ' + ('.S' if lo != '.S' else '.P'), u, d, -10 + g, {H: -8}, .35, vel=.75, a=.12, rel=.6); c.pad(k, 'tuba', lo, u, d, -11 + g, {H: -9}, .2, octave=0, vel=.7, a=.12, rel=.6); c.pad(k, 'cb', lo, u, d, -8 + g, {H: -10}, .1, octave=0 if lo == '.S' else -1, vel=.75, a=.15, rel=.6); c.pad(k, 'vc', lo + ' ' + v[0], u, d, -10 + g, {H: -9}, .3, vel=.75, a=.15, rel=.6); u += d
    for i in range(5): c.drum(k, w, 'DUM! . . . Dum . DUM . . . DUM . Dum .', (10 + i) * b, .5, 1, -7, {H: -9}); c.drum(k, p, ['Dha . Din . Ta . Dha . Ti Ta Dha . Ge Na', 'Dha . Din . Ta Ge Dhin . Ti Ta Dhin . Ge Na'][i % 2], (10 + i) * b, .5, 1, -8, {H: -12}, -.12); c.drum(k, sh, 'Ch . Gh . Gh . Ch . Gh . Ch . Gh .', (10 + i) * b, .5, 1, -16, {H: -9}, .35); c.drum(k, t_, 'Na . Na Te Na . Dhin . Na Te Dhin . Na Na', (10 + i) * b, .5, 1, -11, {H: -11}, .25)
    for i in range(5): c.ost(k, 'vcS', 'S! P R P S P m P R P S P R P', (10 + i) * b, .5, 1, -13, {H: -10}, .25, vel=.5) if i % 2 == 0 else c.ost(k, 'vcS', 'S! P R P S P n P m P R m P n', (10 + i) * b, .5, 1, -13, {H: -10}, .25, vel=.5)
    c.hit(k, one(GONG + 'gong_f.wav', .54, 1, 12), 70, -14, {H: -10}); cym(c, k, 105, 8, -7, {H: -8}); c.hit(k, one(GONG + 'gong_fff.wav', .54, 1, 12), 105, -14, {H: -9}); c.hit(k, bell(SA * 2, 10, 6), 105, -11, {K: -5}, .3); c.hit(k, conch(SA * 2, 5.4, .9, 4), 105, -10, {K: -3}, -.35); c.hit(k, conch(SA * 3, 5, .8, 5), 105.4, -13, {K: -3}, .35); c.drum(k, w, 'DUM! . . . . . . . . . Dum? . . .', 105, .5, 1, -6, {H: -7})
    # 16-17: one voice, and the river
    c.lead(k, voice, 'n:1 P:1 (m)R^:3 S:2 | (.n)S:5 -:2', 112, -4, {H: -2}, 0, octave=0, n_sing=1, raga='megh'); c.pad(k, 'vc', '.m .D', 112, 7, -14, {H: -7}, .3, vel=.4, a=.8, rel=2); c.pad(k, 'vln', 'S', 112, 7, -16, {H: -6}, -.3, octave=1, vel=.35, a=.8, rel=2); c.pad(k, 'vc', '.S .P', 119, 7, -14, {H: -6}, .3, vel=.35, a=1, rel=3.5); c.pad(k, 'vln', "S'", 119, 7, -18, {H: -5}, -.3, vel=.3, a=1, rel=4); c.pad(k, 'cb', '.S', 112, 14, -13, {H: -8}, .1, vel=.4, a=1, rel=4)
    c.lead(k, veena, "-:7 | -:2 S:1 P:1 R':1 S':2", 112, -9, {H: -6}, .25, raga='megh')
    c.shape(k, [(0, 2), (5, 1), (6, 0), (6.5, -.5), (6.95, -3.5), (7.3, -2), (7.7, 1.5), (9.7, 1.5), (9.84, 0), (9.96, -11), (10, -1.2), (13, -.4), (15, 1), (16, .5), (17, 2), (20, 2)]); c.render(comp=(-20, 1.5)); return c

def credits():
    c = Cue('credits', 'megh', .6, 16, 10, seed=72, title='The river finds the ashram'); k = 'full'; b = 16; t_ = tabla(); w = warbank(); sh = shakers()
    c.drone(k, '.P', -10, {H: -13}, 20, first2='.m'); water(c, k, 0, c.len + 2, -17, [(0, 0), (2, 1), (c.len, 1), (c.len + 2, 0)])
    s1 = "S':2 n:1 P:1 | m:1 P:1 n:1 P:1 | (m)R:3 S:1 | .n:1 S:1 R:2"; s2 = "R:1 m:1 P:2 | n:2 P:1 m:1 | (m)R^:3 m:1 | R:1 S:2 -:1"; a1 = "m:1 P:1 n:2 | S':3 n:1 | S':1 R':2 S':1 | n:1 S':3"; a2 = "(m')R':3 S':1 | n:2 P:2 | m:1 P:1 n:1 P:1 | (m)R:2 S:2"
    c.lead(k, bansuri, s1 + '|' + s2, 1 * b, -3, {H: -7}, -.12); c.lead(k, voice, s1 + '|' + s2, 3 * b, -3.5, {H: -6}, .05, octave=0); c.lead(k, bansuri, "-:12 n:.5 P:.5 m:.5 P:.5 S':2 | -:12 R:.5 m:.5 P:1 n:1 P:1", 3 * b, -8, {H: -5}, -.3)
    c.lead(k, voice, a1 + '|' + a2, 5 * b, -3, {H: -6}, .05, octave=0, n_sing=2); c.lead(k, sarangi, a1 + '|' + a2, 5 * b, -9, {H: -6}, .25, hist=False)
    c.lead(k, bansuri, a1 + '|' + a2, 7 * b, -4, {H: -6}, -.15); c.lead(k, voice, s1 + '|' + s2, 7 * b, -5.5, {H: -5}, .1, octave=0, n_sing=4); c.line(k, 'vln', a1 + '|' + a2, 7 * b, -9, {H: -7}, -.3, vel=.7)
    c.lead(k, veena, "S:1 R:1 m:1 P:1 n:1 P:1 m:1 R:2 S:1 .n:1 S:1 R:1 S:3", 0, -4.5, {H: -9}, .2); c.lead(k, veena, "S':1 n:1 P:2 m:1 P:1 (m)R:2 R:1 m:1 R:1 S:1 .n:1 S:3", 9 * b, -4.5, {H: -9}, .2)
    for i in range(1, 9): c.lead(k, veena, ["S:1 P:.5 S':.5 P:1 R:1 S:1 P:.5 n:.5 P:1 m:1 R:1 m:.5 P:.5 m:1 R:1 S:1 .n:1 S:1 R:1", "S:1 P:.5 S':.5 n:1 P:1 m:1 P:.5 n:.5 P:1 m:1 R:1 m:.5 R:.5 S:1 R:1 .n:1 .P:1 .n:1 S:1"][i % 2], i * b, -11, {H: -10}, .35, hist=False, tail=1.2)
    CH = [('.S', "S P", "S'"), ('.m', 'S m', 'P'), ('.n', 'm n', "R'"), ('.S', 'S P', 'R')], [('.S', 'S P', "S'"), ('.P', 'P n', "R'"), ('.n', 'm n', "R'"), ('.S', 'S P', "S'")]
    for i in range(10):
        f = (-6, -3, -3, -2, -2, 0, 0, 1, 1, -5)[i]
        for j, (lo, mid, hi) in enumerate(CH[i % 2]):
            u = i * b + j * 4; c.pad(k, 'cb', lo, u, 4, -12 + f, {H: -11}, .1, octave=0 if lo == '.S' else -1, vel=.5, a=.35, rel=.8); c.pad(k, 'vc', lo, u, 4, -12 + f, {H: -10}, .3, vel=.5, a=.35, rel=.8); c.pad(k, 'vla', mid, u, 4, -16 + f, {H: -9}, .1, vel=.45, a=.5, rel=.9)
            if 4 < i < 9: c.pad(k, 'vln', hi, u, 4, -16 + f, {H: -7}, -.3, vel=.45, a=.5, rel=.9); c.sing(k, mid, u, 4, -13 + f, {H: -5}, vel=.5, kind='ooh', a=.5, rel=1)
            if i > 6 and i < 9: c.pad(k, 'hn', mid, u, 4, -17 + f, {H: -6}, -.3, vel=.45, a=.5, rel=.9)
        if 0 < i: c.drum(k, t_, ['Dha . Dhin . Dhin . Dha Te? | Dha . Dhin . Dhin . Dha . | Dha . Tin . Tin . Ta Te? | Ta . Dhin Na? Dhin . Dha .', 'Dha Ge? Dhin . Dhin Na? Dha . | Dha . Dhin Na? Dhin . Dha Te? | Dha . Tin . Tin Na? Ta . | Te Ti Dhin . Dhin Dhin? Dha Ge?'][i % 2], i * b, .5, 1, -6.5 if i < 9 else -9, {H: -12}, -.18, .005); c.drum(k, sh, 'Ch . . . | Gh? . . . | Ch . . . | Gh? . . Gh?', i * b, 1, 1, -20, {H: -9}, .4)
        if 2 < i < 9: c.drum(k, w, 'DUM . . . | . . Dum? . | Dum . . . | . . Dum? .', i * b, 1, 1, -14, {H: -9})
    c.hit(k, bell(SA * 2, 8, 7), 0, -18, {K: -5}, -.4); c.render(comp=(-20, 1.8)); return c

# ------------------------------------------------------------------ stingers: one-shots, no loop points
def _s(id, raga, m, n, tail, seed, title, space='hall'): return Cue(id, raga, m, 1, n, loop=False, tail=tail, seed=seed, space=space, title=title)
def discovery():
    c = _s('st_discovery', 'megh', .25, 12, 4, 81, 'Something found'); k = 'full'
    for i, h_ in enumerate((2, 3, 4, 5, 6, 8)): c.hit(k, bell(SA * h_, 3.5, i, 1.), i * .9, -14 - i, {H: -5}, (-.4, .3, -.2, .4, -.3, .1)[i]); c.hit(k, string(SA * h_ / 2, 3, ((0, 1, None),), amp=.05, width=.01, t60lo=4, t60hi=1.4, bw=.03, bh=.0005, gap=.0006) * 5, i * .9, -12, {H: -6}, (.3, -.3)[i % 2])
    c.pad(k, 'vln', "S'", 1, 10, -12, vel=.45, a=1.2, rel=1.6, pan=-.3, sends={H: -6}); c.pad(k, 'vc', '.S S', 0, 11, -13, vel=.4, a=.9, rel=1.6, pan=.3, sends={H: -8}); c.sing(k, "S S'", 2, 9, -11, {H: -3}, vel=.5, kind='ooh', a=.8, rel=1.5); c.render(lu=-17); return c
def checkpoint():
    c = _s('st_checkpoint', 'megh', .25, 7, 4, 82, 'A lamp is lit'); k = 'full'
    c.hit(k, chime(1174.6 * 2, 2.4, 2), 0, -9, {H: -5}, -.2); c.hit(k, bell(SA * 4, 3.5, 2, .8), .1, -14, {H: -5}, .2); c.hit(k, jal(SA * 6, 2, 1), 2, -13, {H: -4}, .4); c.hit(k, jal(SA * 8, 2, 2), 4, -15, {H: -4}, -.4); c.sing(k, "S S'", 0, 6, -11, {H: -4}, vel=.45, kind='ooh', a=.5, rel=1.6); c.pad(k, 'vc', '.S', 0, 7, -13, {H: -8}, .2, vel=.4, a=.5, rel=1.5); c.hit(k, np.stack([dundubhi()[0]] * 2), 0, -14, {H: -6}); c.render(lu=-18); return c
def death():
    c = _s('st_death', 'bhairav', .5, 12, 5, 83, 'The breath goes out'); k = 'full'
    c.hit(k, one(GONG + 'gong_f.wav', .42, 1, 10), 0, -8, {H: -8}); w = warbank()
    for t, g in ((0, -4), (2.2, -9), (5.4, -12), (9.4, -16)): c.drum(k, w, 'DUM', t, 1, 1, g, {H: -6})
    c.lead(k, sarangi, 'd~:3 P:1 m:1 (m)r~:3 .S/:4', .6, -4, {H: -5}, .1, tail=.8); c.pad(k, 'vcT', '.S .d', 0, 9, -11, {H: -8}, .3, vel=.55, a=.3, rel=3); c.pad(k, 'cb', '.S', 0, 11, -8, {H: -8}, .1, vel=.6, a=.2, rel=3); c.sing(k, '.r .d', 1, 8, -11, {H: -4}, vel=.5, kind='ooh', a=1, rel=3); c.render(lu=-17); return c
def victory():
    c = _s('st_victory', 'megh', .2, 35, 5, 84, 'Dust settles'); k = 'full'; p = pakhawaj(); w = warbank()
    c.drum(k, p, 'Ti Ta Ka Ta Ge Ti Ge Na Dha! . ' * 2 + 'Ti Ta Ka Ta Ge Ti Ge Na', 0, .5, 1, -4, {H: -11}); c.drum(k, w, 'DUM! . . . . . . . Tak . ' * 2 + 'DUM! . . . . . Tak Tak', 0, .5, 1, -7, {H: -9}); c.drum(k, p, 'Dha!', 14, 1, 1, -2, {H: -8}); c.drum(k, w, 'DUM! . . . . . . DUM?', 14, 1, 1, -4, {H: -7})
    c.lead(k, shehnai, "S:2 P:3 S:2 P:3 S:1 P:1 n:1 P:1 | S':12 -:1", 0, -7, {H: -6}, .1, octave=0); c.line(k, 'hn', "S:5 P:5 P:4 | S':16", 0, -7, {H: -6}, -.3, vel=.85, a=.06, rel=1.4); c.pad(k, 'tbn', '.S .P', 14, 15, -9, {H: -8}, .35, vel=.75, a=.08, rel=1.6); c.pad(k, 'tuba', '.S', 14, 15, -10, {H: -8}, .2, vel=.7, a=.08, rel=1.6); c.pad(k, 'vln', "S' P", 14, 16, -11, {H: -6}, -.3, octave=1, vel=.7, a=.1, rel=2); c.pad(k, 'vc', '.S .P', 14, 16, -10, {H: -8}, .3, vel=.7, a=.1, rel=2)
    c.sing(k, "S P S'", 14, 15, -7, {H: -5}, vel=.8, a=.12, rel=2); c.hit(k, conch(SA * 2, 3.6, .9, 8), 14, -11, {K: -3}, -.3); c.hit(k, bell(SA * 2, 6, 8), 14, -13, {K: -5}, .3); c.hit(k, one(GONG + 'gong_f.wav', .54, 1, 8), 14, -14, {H: -9}); c.render(lu=-15); return c
def perfect_recall():
    c = _s('st_perfect_recall', 'megh', .1, 6, 1.6, 85, 'Caught'); k = 'full'
    x = np.stack([bell(SA * 4, 1.2, 3, 1.3)] * 2)[:, :int(.14 * SR)][:, ::-1].copy(); x *= np.linspace(0, 1, x.shape[1]) ** 2; c.hit(k, x, 0, -4, {H: -8}); a = [one(f, 1.5, .5, 1.2) for f in find(ANV + '*v2*')]
    c.hit(k, a[1], 1.4, -9, {H: -7}, .1); c.hit(k, bell(SA * 4, 2., 3, 1.3), 1.4, -6, {H: -5}, -.15); c.hit(k, chime(SA * 12, 1.4, 3), 1.4, -12, {H: -5}, .25); c.hit(k, string(SA * 2, 1.6, ((0, 1, .1),), amp=.05, width=.007, t60lo=2.5, t60hi=.9, bw=.012, bh=.0022, k=.12) * 7, 1.4, -6, {H: -7}); c.drum(k, warbank(), 'DUM', 1.4, 1, 1, -8, {H: -12}); c.render(lu=-15, comp=(-10, 1.3)); return c
def card(n, raga, title, space, f):
    def g():
        c = _s(f'st_card{n}', raga, .8, 7, 4.5, 90 + n, title, space); f(c, 'full', space); c.hit('full', np.stack([dundubhi()[n % 4]] * 2), 0, -7, {space: -5}); c.hit('full', bell(SA, 7, n, .9), 0, -14, {space: -6}, .3); c.pad('full', 'cb', '.S', 0, 6.5, -10, {space: -9}, .1, vel=.5, a=.4, rel=2.5); c.render(lu=-17); return c
    return g
def _c1(c, k, s): c.put(k, tanpura('.D', 'marwa', 5.6, 5.6, 3), 0, -12, {s: -12}); c.lead(k, bansuri, 'D:.5 N:.5 (N)D:1.5 M:.5 G:.5 r:2.5', .5, -3, {s: -5}, -.1); c.pad(k, 'vc', '.D r', 0, 6.5, -13, {s: -7}, .3, vel=.4, a=1, rel=2.5); c.pad(k, 'vlaT', 'G', 1, 5.5, -17, {s: -6}, -.3, vel=.35, a=1.5, rel=2.5)
def _c2(c, k, s):
    c.lead(k, veena, '.N:.5 r:.5 (M)G:2 M:.5 G:.5 r:1 S:1.5', .5, -3, {s: -7}, -.15); c.sing(k, '.N G', .5, 5.5, -11, {s: -2}, vel=.4, kind='ooh', a=1.2, rel=2.5); c.pad(k, 'vc', '.S .N', 0, 6.5, -13, {s: -7}, .3, vel=.4, a=1, rel=2.5)
    for i, t in enumerate("G' r' N D M G r".split()): c.hit(k, jal(shz(t, 'puriya', 1), 2, i), 3 + i * .5, -13 - i * .5, {s: -2}, (-1) ** i * .5)
def _c3(c, k, s): c.lead(k, sarod, 'S:.5 R:.5 (m)g~:2.5 m:.5 R:1 S:2', .5, -3, {s: -8}, -.15); c.pad(k, 'hn', '.d S g', 1, 5.5, -13, {s: -5}, -.3, octave=0, vel=.45, a=1, rel=2.5); c.pad(k, 'tbn', '.d', 1, 5.5, -13, {s: -7}, .35, vel=.45, a=1, rel=2.5); c.sing(k, 'S g', 1, 5, -10, {s: -3}, octave=-1, vel=.5, kind='ooh', a=1, rel=2.5); c.hit(k, one(find(ANV + '*v2*')[0], .7, .3, 2), 0, -14, {s: -4}, .2)
def _c4(c, k, s): c.hit(k, conch(SA * 2, 4.6, .85, 6), 0, -9, {s: -4}, -.3); c.lead(k, voice, "-:1 G:.5 m:.5 (P)d~:2.5 P:.5 m:.5 r:1.5", 0, -3.5, {s: -4}, .05, octave=0, n_sing=2); c.pad(k, 'vlnT', "S' d", 0, 6.5, -14, {s: -5}, -.3, vel=.45, a=1.2, rel=2.5); c.pad(k, 'vc', '.S .P', 0, 6.5, -12, {s: -7}, .3, vel=.45, a=.8, rel=2.5); c.swell(k, 'tbn', '.S .d', 1, 6, -11, {s: -6}, .3)
CUES = dict(release=release, credits=credits, st_discovery=discovery, st_checkpoint=checkpoint, st_death=death, st_victory=victory, st_perfect_recall=perfect_recall, st_card1=card(1, 'marwa', 'Chapter I: Naimisha', H, _c1), st_card2=card(2, 'puriya', 'Chapter II: The stepwell', W, _c2), st_card3=card(3, 'darbari', 'Chapter III: The forge-temple', F, _c3), st_card4=card(4, 'bhairav', 'Chapter IV: Trikakud', K, _c4))
