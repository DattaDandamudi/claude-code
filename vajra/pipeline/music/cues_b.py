"""Shushna's pool (Puriya), the forge-temple at night (Darbari Kanada, Malkauns)."""
from cues_a import *
ANV = 'VCSL/Idiophones/Struck Idiophones/Anvil/'; BRK = 'VCSL/Idiophones/Struck Idiophones/Brake Drum/'
def ch2_explore():
    c = Cue('ch2_explore', 'puriya', .96, 7, 8, seed=31, space='well', title='The stepwell at blue hour'); b = 7; c.rub = .028
    c.drone('bed', '.N', -9, {W: -12}, 6, span=4 * c.bar)
    for i, (lo, mid, hi) in enumerate([('.S', '.N', 'G'), ('.S', '.D', 'r'), ('.N', '.M', 'G'), ('.S', '.N', 'r')]):
        c.pad('bed', 'cb', '.S', i * b, b, -11, {W: -12}, .1, vel=.4, a=1.5, rel=2); c.pad('bed', 'vc', lo, i * b, b, -12, {W: -9}, .3, vel=.35, a=2, rel=2.5); c.pad('bed', 'vla', mid, i * b + 2, b - 1, -15, {W: -6}, -.25, vel=.3, a=2.5, rel=3); c.sing('bed', hi, i * b + 1, b - 2, -11, {W: -2}, vel=.3, kind='ooh', a=2.2, rel=3)
    r = rng(5)
    for i in range(13): c.hit('bed', drop(i), r.uniform(0, 28), -16 + r.uniform(-5, 2), {W: 2}, r.uniform(-.8, .8))
    c.lead('lead', veena, '-:1 .N:.5 r:.5 G:3 (M)G:2 | -:2 .N:1 .D:1 .N:3 | r:1 G:1 M:1 G/:2 r:2 | (r)S:3 -:4', 0, -3, {W: -9}, -.2)
    c.lead('lead', voice, 'G:2 M:.5 G:.5 r:1 G:3 | .N:1 r:1 (r)S:3 -:2', 28, -5, {W: -2}, .15, octave=1, vowels=('oo', 'oh'), n_sing=2); c.lead('lead', veena, '-:5 .D:.5 .N:.5 r:1', 35, -2.5, {W: -8}, -.2)
    c.lead('lead', bansuri, 'M:.5 D:.5 N:3 D:1 M:1 G:1 | M:.5 G:.5 r:2 S:3 -:1', 42, -4, {W: -4}, -.05, octave=0)
    j = {t: [jal(shz(t, 'puriya', 1), 1.9, i)] for i, t in enumerate(["G'", "r'", 'N', 'D', 'M', 'G', 'r', 'S', '.N'])}; w = warbank(); sh = shakers()
    for i, pt in enumerate(["G' . r' . N . D . M . G . r .", "N . . D . . M . G . . . .N .", "r' . N . D . M . G . r . S .", ". . G . M . G . r . . . .N ."]): c.drum('pulse', j, pt, i * b, .5, 1, -7, {W: -3}, .2, .01, .25)
    c.drum('pulse', w, 'Dum . . . . . Tok? . . . Dum? . . .', 0, .5, 4, -8, {W: -6}); c.drum('pulse', sh, 'Ch? . . . . . Ch? . . . Ch? . . .', 0, .5, 4, -19, {W: -4}, -.35); c.drum('pulse', tabla(), 'Tin? . Tin? . Na? . Dhin . Na? . Dhin? . Na? .', 0, .5, 4, -11, {W: -5}, -.1)
    c.render({'bed': 4, 'pulse': 4}, stem_gain={'bed': -2}); return c

def ch2_combat():
    c = Cue('ch2_combat', 'puriya', .24, 7, 24, seed=32, space='well', title='Shushna, the Parcher'); b = 7; w = warbank(True); p = pakhawaj(tight=True)
    P = ['Dha! . Dhet! . Ta . Ti Ta Ka! Ta Ge Ti Ge Na', 'Dha! . Ge . Dhet! . Ti Ta Dhet! . Ge Ti Ge Na', 'Dha! Ti Ta Dha Ti Ta Ka! Ta Ge! . Ta! . Ge Na', 'Dhet! . Dhet! . Dha! . Ti Ta Ka! Ta Ge Ti Ge Na']
    for i in range(10): c.drum('drums', p, P[(0, 1, 0, 2, 3)[i % 5]], i * b, .5, 1, -1.5, {W: -16}, -.12)
    c.drum('drums', p, 'Ti! Ta Ka Ta Ge Ti Ge Na Dha! . ' * 3, 10 * b - 1, .5, 1, -1.5, {W: -16}, -.12)
    for i in range(12): c.drum('drums', w, wpat(i, 12, ['DUM! . . . . . DUM . . . Dum . Dum .', 'DUM! . . . Dum . DUM . . . DUM . Tak Tak']), i * b, .5, 1, -6.0, {W: -14}); c.drum('drums', w, '. . Tik . . Tik? Tik! . Tik . Tik! . Tik? Tik', i * b, .5, 1, -13, {W: -14}, .3); c.drum('drums', w, 'Don! . . . . . Don . . . Don . . .', i * b, .5, 1, -8, {W: -15}, .1)
    # orchestra: parched tremolo, tivra Ma grinding against Ga over a fixed Sa
    for j in range(2): c.hit('orch', didg(12 * c.bar, which=(2, 8)[j]), j * 12 * b, -5, {W: -12}, .0)
    A = ['.S! .S G .S .S r .S! .S M .S G! .S r .N', '.S! .S G .S .S r .S! .S M! G r! .S .N r']; B_ = ['.N! .N G .N .N r .N! .N M .N G! .N M D', '.D! .D G .D .D r .D! .D M! G D! M G r']
    for s_ in range(3):
        for i in range(8): q = (A, B_, A)[s_][i % 2]; c.ost('orch', 'vcS', q, (s_ * 8 + i) * b, .5, 1, -3.0, {W: -17.0}, .25); c.ost('orch', 'vlaS', q, (s_ * 8 + i) * b, .5, 1, -4.5, {W: -17.0}, -.1); c.ost('orch', 'cbS', '.S! . . . . . .S . . . .S . . .', (s_ * 8 + i) * b, .5, 1, -5.5, {W: -18.0}, .15)
        t = s_ * 56; h1, h2 = [('D r', 'M r'), ('G N', 'M D'), ("D r'", 'G N')][s_]; l1, l2 = [('.D', '.M'), ('.N', '.D'), ('.D', '.S')][s_]
        for j, (h_, l_) in enumerate(((h1, l1), (h2, l2))): u = t + j * 28; c.pad('orch', 'hn', h_, u, 26, -13.0, {W: -11}, -.3, vel=.75, a=.2, rel=.6); c.pad('orch', 'tbn', l_, u, 26, -12.0, {W: -12}, .35, vel=.8, a=.12, rel=.5); c.pad('orch', 'tuba', '.S', u, 26, -14.0, {W: -13}, .2, vel=.7, a=.12, rel=.5); c.pad('orch', 'vlnT', h_, u, 27, -15.0, {W: -9}, -.3, octave=1, vel=.55, a=.8)
        c.swell('orch', 'tbn', l2 + ' .S', t + 49, 7, -8, {W: -12}, .3); c.ost('orch', 'tbnS', '.S! . . . . . .M! . . . .G! . .r .', t + 28, .5, 4, -7, {W: -16.0}, .3)
    th = '.N:3 r:2 G:2 | M:3 G:4 | r:3 G:2 r:2 | S:7 | G:3 M:2 D:2 | N:5 D:2 | M:3 D:2 M:2 | G:7'
    c.lead('high', sarangi, th + " | N:3 r':4 | N:3 D:2 M:2 | G:3 M:2 G:2 | r:3 S:4", 0, -3, {W: -9}, .15, octave=1, grit=2.); c.line('high', 'vln', th + " | N:3 r':4 | N:3 D:2 M:2 | G:3 M:2 G:2 | r:3 S:4", 0, -4.5, {W: -11}, -.2, octave=1, vel=.9, a=.06); c.line('high', 'hn', th + " | N:3 r':4 | N:3 D:2 M:2 | G:3 M:2 G:2 | r:3 S:4", 0, -3, {W: -11}, -.3, vel=.95, a=.05); c.line('high', 'tbn', th + ' | N:7 | N:3 D:4 | G:7 | r:3 S:4', 0, -7, {W: -12}, .35, octave=-1, vel=.9, a=.05)
    for j, ch in enumerate(['D r G', "G N", "D r G'"]): c.sing('high', ch, j * 28, 26, -11, {W: -9}, vel=.9, a=.12, rel=.6)
    for i in range(12): c.drum('high', w, 'Tak! . Tak? . Tak . Tak! . Tak? . Tak! Tak? Tak Tak', i * b, .5, 1, -8, {W: -14}, .15)
    c.hit('high', one(GONG + 'gong_fff.wav', .56, 1, 8), 0, -16, {W: -12}); cym(c, 'high', 0, 12, -10, {W: -12}); cym(c, 'high', 56, 10, -13, {W: -12}); c.shape('orch', [(0, -4.5), (4, -3), (11.9, .5), (12, -5), (16, -3), (20, 0), (23.9, 1.5), (24, -4.5)]); c.shape('drums', [(0, .5), (.5, -.5), (6, 0), (6.1, -3), (9, -2), (11.4, 1.5), (11.95, 1.5), (12, .5)]); c.shape('high', [(0, -3), (6, -1), (11.9, 2), (12, -3)]); c.render({'drums': 12, 'high': 12}, comp=(-18, 1.45), duck=3.5, stem_gain={'drums': 2., 'orch': 3.5, 'high': 3.}, eqs={'drums': [('hp', 38), ('ls', 85, -3), ('pk', 152, -2, 1.6), ('hs', 3500, 2.5)], 'high': [('pk', 480, -2.5, 1.1)]}); return c

def ch3_explore():
    c = Cue('ch3_explore', 'darbari', .88, 16, 4, seed=41, title='The forge-temple at night'); b = 16; c.rub = .03
    c.drone('bed', '.P', -9, {H: -12}, 7, span=2 * c.bar)
    for i, (lo, mid, hi) in enumerate([('.S', '.P', 'S'), ('.d', '.d', 'g'), ('.m', '.d', 'S'), ('.P', '.n', 'R')]):
        t = i * 8; c.pad('bed', 'cb', lo if i != 1 else '.S', t, 8, -10, {H: -10}, .1, vel=.45, a=1.4, rel=2, octave=0 if lo == '.S' or i == 1 else -1); c.pad('bed', 'vc', lo, t, 8, -11, {H: -9}, .3, vel=.4, a=1.6, rel=2); c.pad('bed', 'vla', mid, t, 8, -14, {H: -8}, -.2, vel=.3, a=2, rel=2.5); c.sing('bed', hi, t + 1, 6.5, -9.5, {H: -2}, octave=-1, vel=.4, kind='ooh', a=2, rel=2.5); c.pad('bed', 'hn', hi, t + 3, 5, -20, {H: -3}, -.35, octave=-1, vel=.25, a=2, rel=2)
    a = [one(f, .6, .4, 2.5) for f in find(ANV + '*v1*')]; w = warbank()
    for t, g in ((8, -24), (24, -25), (26, -29)): c.hit('bed', eq(a[int(t) % 3], ('lp', 3000)), t, g + 6, {H: 2}, .5)
    for t in (0, 16): c.drum('bed', w, 'Dum', t, 1, 1, -7, {H: -6}); c.drum('bed', w, 'Dum?', t + .75, 1, 1, -6, {H: -6})
    c.hit('bed', bell(SA, 9, 2, .7), 16, -17, {H: -3}, .4)
    c.lead('lead', sarod, '-:1 S:1 R:1 (m)g~:4 (m)R:1 S:2 .n:.5 S:.5 R:1 S:3 -:1', 0, -3.5, {H: -10}, -.2); c.lead('lead', sarangi, '.n:1 S:1 .d~:4 .n:1 .P:3 -:1 .m:.5 .P:.5 .d~:2 .n:1 S:1 | R:2 (m)g~:4 m:1 R:2 S:2 -:2 R:.5 m:.5 P:2', 16, -3.5, {H: -7}, .15)
    c.lead('lead', sarod, '(n)d~:3 n:1 P:2 m:.5 P:.5 (m)g~:3 m:1 R:1 S:3 -:1', 48, -1, {H: -10}, -.2); c.lead('lead', voice, "-:8 S:2 (m)g~:4 R:2 | S:5 -:11", 40, -12, {H: -1}, 0., octave=0, vowels=('oo', 'oh'), n_sing=3)
    for t in (0, 13.75, 15, 62.5): c.chikari('lead', t, -13, .2, {H: -8})
    c.render({'bed': 2}, stem_gain={'bed': -4}, tilt=.5, eqs={'bed': [('ls', 130, 5)]}); return c

def ch3_combat():
    c = Cue('ch3_combat', 'malkauns', .22, 7, 28, seed=42, space='forge', title='Yantra-dvarapala, the bronze guardian'); b = 7; w = warbank(True); p = pakhawaj(tight=True); an = [one(f, .8, .3, 1.5) for f in find(ANV + '*v3*')]; an2 = [one(f, 1.1, .3, .8) for f in find(ANV + '*v2*')]; bk = [one(f, 1, .3, .8) for f in find(BRK + '*')][:8]
    M = dict(AN=an, An=an2, Bk=bk)
    P = ['Dha! . Din . Ta . Ti Ta Ka! Ta Ge Ti Ge Na', 'Dha! . Ta Ka Dha . Ti Ta Dhet! . Ge Ti Ge Na']
    for i in range(12): c.drum('drums', p, P[i % 2], i * b, .5, 1, -2.0, {F: -15}, -.12)
    c.drum('drums', p, 'Ti! Ta Ka Ta Ge Ti Ge Na Dha! . ' * 3, 12 * b - 1, .5, 1, -2.0, {F: -15}, -.12)
    for i in range(14): c.drum('drums', w, wpat(i, 14, ['DUM! . . . . . DUM! . . . DUM! . . .']), i * b, .5, 1, -6.0, {F: -13}); c.drum('drums', M, ['An! . Bk? . Bk . An . Bk? . An . Bk? Bk?', 'An! . Bk? Bk? Bk . An . Bk? . An . Bk Bk'][i % 2], i * b, .5, 1, -12, {F: -12}, .3, .001); c.drum('drums', w, '. . Tik? . Tik . . . Tik? . . . Tik Tik?', i * b, .5, 1, -14, {F: -14}, -.3)
    A = ['.S! .S g .S m .S .S! d .S m .S! g .S .n', '.S! .S g .S m .S .S! d .S n .S! d m g']; B_ = ['.m! .m d .m S .m .m! d .m S .m! d .m g', '.d! .d g .d S .d .d! g .d m .d! g .n S']
    for s_ in range(7):
        q = (A, A, B_, A, B_, B_, A)[s_]
        for i in range(4): u = (s_ * 4 + i) * b; c.ost('orch', 'vcS', q[i % 2], u, .5, 1, -3.5, {F: -17.0}, .25); c.ost('orch', 'vlaS', q[i % 2], u, .5, 1, -5.0, {F: -17.0}, -.1); c.ost('orch', 'tubaS', '.S! . . . . . .S! . . . .S! . . .', u, .5, 1, -6, {F: -17.0}, .2, 0); c.ost('orch', 'tbnS', ['.S! . . . .g . .S! . . . .m! . .g .', '.S! . . . .g . .d! . . . .m! . .g .'][i % 2], u, .5, 1, -6, {F: -16.0}, .35)
        h_ = ['m d', 'g n', "m d S'", "d S' g'", "m d S'", 'g n', "d S'"][s_]; c.pad('orch', 'hn', h_, s_ * 28 + 14, 13, -13.0, {F: -9}, -.3, vel=.75, a=.15, rel=.5)
        if s_ > 1: c.pad('orch', 'vlnT', h_, s_ * 28, 27, -16.0, {F: -9}, -.3, octave=0 if "'" in h_ else 1, vel=.6, a=.4)
    th = "g:3 m:2 d:2 | n:3 d:4 | m:3 g:2 m:2 | g:3 S:4 | .n:3 S:2 g:2 | m:3 d:4 | n:3 d:2 m:2 | (d)m:7 | d:3 n:2 S':2 | g':3 S':4 | n:3 d:2 m:2 | d:3 m:4 | g:3 m:2 g:2 | S:7"
    c.line('high', 'hn', th, 0, -2.5, {F: -10}, -.3, vel=.95, a=.05); c.line('high', 'tbn', th, 0, -6, {F: -11}, .35, octave=-1, vel=.95, a=.05); c.lead('high', shehnai, th, 0, -5.5, {F: -8}, .1, octave=1); c.line('high', 'vln', th, 0, -4, {F: -9}, -.2, octave=1, vel=.9, a=.06)
    for j, ch in enumerate(["m d S'", "S g m", "g n", "d S' g'", "m d S'", 'S g m', "S m S'"]): c.sing('high', ch, j * 14, 13, -11, {F: -8}, vel=.9, a=.1, rel=.5)
    for i in range(14): c.drum('high', M, 'AN! . . . . . AN . . . AN! . . .', i * b, .5, 1, -11, {F: -9}, -.25, .001); c.drum('high', w, 'Tak . Tak? Tak? Tak . Tak! . Tak? . Tak! . Tak Tak', i * b, .5, 1, -9, {F: -13}, .15)
    cym(c, 'high', 0, 10, -10, {F: -11}); cym(c, 'high', 56, 10, -12, {F: -11}); c.hit('high', one(GONG + 'gong_fff.wav', .5, 1, 8), 0, -17, {F: -11}); c.shape('orch', [(0, -4.5), (6, -3), (13.9, .5), (14, -5), (18, -3), (24, .5), (27.9, 1.5), (28, -4.5)]); c.shape('drums', [(0, .5), (.5, -.5), (7, 0), (7.1, -3), (10.5, -2), (13.4, 1.5), (13.95, 1.5), (14, .5)]); c.shape('high', [(0, -3), (7, -1), (13.9, 2), (14, -3)]); c.render({'drums': 14, 'high': 14}, comp=(-18, 1.45), duck=3.5, stem_gain={'drums': 2., 'orch': 3.5, 'high': 3.}, eqs={'drums': [('hp', 38), ('ls', 85, -3), ('pk', 152, -2, 1.6), ('hs', 3500, 2.5)], 'high': [('pk', 480, -2.5, 1.1)]}); return c

def forge():
    c = Cue('forge', 'darbari', .88, 16, 3, seed=43, space='forge', title='The reforging: hammers in Teentaal'); b = 16; w = warbank(); p = pakhawaj(); big = [one(f, .62, .5, 3) for f in find(ANV + '*v3*')]; md = [one(f, .9, .4, 2) for f in find(ANV + '*v2*')]; sm = [one(f, 1.25, .3, 1) for f in find(ANV + '*v1*')]
    # one cycle: sledge on sam and the two talis, empty hand on khali (9), two smaller hammers answering between
    for bt in range(16):
        k = bt % 4 == 0; kh = bt in (8, 9, 10, 11); c.hit('hammer', (big if k and not kh else md)[bt % 3], bt, (-5 if k else -10) - (7 if kh else 0), {F: -9}, (-.1, .25, -.3, .3)[bt % 4]); 
        if bt % 2: c.hit('hammer', sm[bt % 3], bt + .5, -17 - (3 if kh else 0), {F: -8}, .5); c.hit('hammer', sm[(bt + 1) % 3], bt + .75, -20, {F: -8}, -.45)
    c.drum('hammer', p, 'Dha! . Dhin . Dhin . Dha . | Dha . Dhin . Dhin . Dha Ge? | Dha . Tin . Tin . Ta . | Ta . Dhin Ge? Dhin . Dha Ge?', 0, .5, 1, -4, {F: -12}, -.1); c.drum('hammer', w, 'DUM! . . . | Dum . . . | . . . . | DUM . . Dum?', 0, 1, 1, -4, {F: -11})
    for i in range(4): c.hit('hammer', bellows(4 * c.m, i), i * 4, -9, {F: -10}, 0)
    c.drone('rite', '.P', -12, {F: -12}, 10)
    c.lead('rite', sarangi, '.n:1 S:1 R:1 (m)g~:4 m:1 R:2 S:4 -:2 | .n:1 S:1 .d~:4 .n:1 .P:3 .m:.5 .P:.5 .n:1 S:3 -:1 | m:1 P:1 (n)d~:4 n:1 P:2 m:1 (m)g~:3 m:.5 R:1.5 S:1', 0, -4.5, {F: -7}, .12)
    for i, (lo, hi, ch) in enumerate([('.S', 'S g', 'S P'), ('.S', '.P R', 'S g'), ('.d', 'S g', 'g d'), ('.P', '.n R', 'R P'), ('.m', '.d S', 'S m'), ('.d', '.d g', 'g d'), ('.m', 'S m', "m d S'"), ('.d', 'g d', "g d S'"), ('.n', 'R m', "m n"), ('.S', 'S P', "S P S'"), ('.d', 'S g', 'S g d'), ('.P', '.n R', 'R P')]):
        t = i * 4; u = -4 if i < 4 else -2 if i < 8 else 0; c.pad('rite', 'cb', lo, t, 4, -9 + u, {F: -11}, .1, octave=0 if lo in ('.S',) else -1, vel=.6, a=.4, rel=.8); c.pad('rite', 'vc', lo + ' ' + hi.split()[0], t, 4, -11 + u, {F: -10}, .3, vel=.6, a=.5, rel=.8); c.pad('rite', 'tbn', lo, t, 4, -11 + u, {F: -9}, .35, vel=.6, a=.5, rel=.8); c.pad('rite', 'hn', hi, t, 4, -11.5 + u, {F: -8}, -.3, vel=.55, a=.6, rel=.8); c.sing('rite', ch, t, 3.8, -8 + u, {F: -5}, octave=-1 if i < 8 else 0, vel=.7, a=.4, rel=1.)
    c.line('rite', 'vln', "P:2 n:2 S':4 | S':2 R':2 n:2 P:2", 32, -11, {F: -8}, -.3, vel=.7, a=.3); c.hit('rite', bell(SA / 2 * 1.0, 10, 9, .8), 0, -14, {F: -8}, .3); cym(c, 'rite', 32, 4, -12, {F: -9}); c.render({'hammer': 1}, eqs={'hammer': [('pk', 50, -3, 1.1)]}); return c
CUES = dict(ch2_explore=ch2_explore, ch2_combat=ch2_combat, ch3_explore=ch3_explore, ch3_combat=ch3_combat, forge=forge)
