"""Trikakud before dawn: raga Bhairav, from a single voice in the wind to the whole saptak.
Phase 3's ostinato climbs all seven swaras, S r G m P d N, one for each river, and never reaches the upper Sa: `release` begins on it."""
from cues_b import *
def ch4_climb():
    c = Cue('ch4_climb', 'bhairav', .72, 7, 10, seed=51, space='sky', title='The stair of wind'); b = 7; c.rub = .028
    c.drone('bed', '.P', -10, {K: -12}, 6, span=5 * c.bar)
    for i, (lo, mid, hi) in enumerate([('.S', '.P', 'S'), ('.S', '.d', 'r'), ('.P', '.N', 'G'), ('.m', '.d', 'S'), ('.S', '.P', 'r')]):
        c.pad('bed', 'cb', '.S' if lo != '.m' else '.m', i * b, b, -11, {K: -11}, .1, octave=0 if lo != '.m' else -1, vel=.45, a=1.2, rel=1.8); c.pad('bed', 'vc', lo, i * b, b, -11, {K: -9}, .3, vel=.4, a=1.4, rel=2); c.pad('bed', 'vla', mid, i * b, b, -14, {K: -8}, -.2, vel=.35, a=1.8, rel=2); c.pad('bed', 'vlnT', hi, i * b + 1, b - 1, -17, {K: -5}, -.35, octave=1, vel=.3, a=2, rel=2); c.sing('bed', hi, i * b + 1, b - 1.5, -12, {K: -2}, vel=.35, kind='ooh', a=1.6, rel=2.4)
    c.hit('bed', conch(SA, 5, .7, 9), 21, -17, {K: -2}, -.5)
    c.lead('lead', voice, '(S)d~:3 P:2 (P)m:2 | G:1 m:1 P:1 G:1 m:1 r~:2 | S:4 -:3', 0, -3, {K: -4}, -.05, octave=0, n_sing=1)
    c.lead('lead', bansuri, "-:5 G:1 m:1 | d~:3 P:1 d:1 N:1 d:1 | P:2 m:1 G:1 m:1 (G)r~:2 | S:3 -:4", 21, -5, {K: -5}, .2); c.lead('lead', voice, "G:1 m:1 d~:3 N:1 S':1 | (S')r'~:3 S':2 N:1 d:1 | P:1 d~:2 P:1 m:1 G:1 m:1 | r~:4 S:2 -:1", 42, -3, {K: -4}, -.05, octave=0, n_sing=2); c.lead('lead', shehnai, "-:2 d:2 N:1 S':2 | -:7", 63 - 7, -13, {K: 0}, .5)
    c.lead('lead', veena, "-:4 S:.5 r:.5 G:.5 m:.5 P:1", 14, -3, {K: -8}, .3); c.lead('lead', veena, "-:3 P:1 d:1 N:1 S':1", 42 - 7, -4, {K: -8}, .3)
    w = warbank(); sh = shakers(); p = pakhawaj()
    for i in range(5): c.drum('pulse', p, ['Dha . Din . Ta? . Ti? Ta? Ka . Ge . Na? .', 'Dha . Din . Ta? . Ti Ta Ka? . Ge Ti? Ge Na?'][i % 2], i * b, .5, 1, -7, {K: -10}, -.1); c.drum('pulse', w, 'DUM . . . . . Dum? . . . Dum . . Dum?', i * b, .5, 1, -7, {K: -9}); c.drum('pulse', sh, 'Gh . . . Gh? . Gh . Gh? . Gh . Gh? .', i * b, .5, 1, -16, {K: -9}, .35)
    for i in range(5): c.ost('pulse', 'vcS', ['.S! . .P . .S . .d! . .P . .m! . .P .', '.S! . .P . .S . .d! . .N . .d! . .P .'][i % 2], i * b, .5, 1, -9, {K: -9}, .25, vel=.45); c.ost('pulse', 'vlaS', ['S . . P . S . . P . S . P .', 'S . . d . S . . d . P . m .'][i % 2], i * b, .5, 1, -14, {K: -8}, -.25, vel=.4)
    c.render({'bed': 5, 'pulse': 5}, stem_gain={'bed': -2}, eqs={'pulse': [('pk', 50, -4, 1.1)], 'lead': [('pk', 720, -2.5, .9)]}); return c

VP = ['Dha! . Din . Ta . Ti Ta Ka! Ta Ge Ti Ge Na', 'Dha! . Ti Ta Dha . Ti Ta Ka! Ta Ge Ti Ge Na', 'Dha! Ge Ti Ta Ge Ti Ta! Ti Ka Ta! Ge Ti Ge Na', 'Dhet! . Dhet! . Dha! . Ti Ta Ka! Ta Ge Ti Ge Na']
def vritra_p1():
    c = Cue('vritra_p1', 'bhairav', .18, 7, 32, seed=61, space='sky', title='Vritra: the coils'); b = 7; w = warbank(True); p = pakhawaj(tight=True)
    for i in range(14): c.drum('drums', p, VP[(0, 1, 0, 2, 0, 1, 3, 2)[i % 8]], i * b, .5, 1, -2.0, {K: -18}, -.12)
    c.drum('drums', p, 'Ti! Ta Ka Ta Ge Ti Ge Na Dha! . ' * 3, 14 * b - 1, .5, 1, -2.0, {K: -18}, -.12)
    for i in range(16): c.drum('drums', w, wpat(i, 16, ['DUM! . . . . . Dum . . . Dum . . .', 'DUM! . . Dum . . DUM . . . Dum . Tak Tak']), i * b, .5, 1, -6.0, {K: -15}); c.drum('drums', w, 'Tik? . Tik . Tik? . Tik! . Tik? . Tik! . Tik? Tik', i * b, .5, 1, -15, {K: -15}, .3)
    # the coils: a low line that winds round Sa by half steps and slides back
    for j, q in enumerate((2, 3)): c.hit('orch', didg(16 * c.bar, which=q), j * 16 * b, -7, {K: -10})
    A = ['.S! .S .r .S .S .r .S! .S .G .S .r! .S .r .S', '.S! .S .r .S .S .G .m! .G .r .S .r! .S .S .r']; B_ = ['.d! .d .N .d .d .N .S! .N .d .d .P! .d .N .d', '.m! .m .P .m .m .P .d! .P .m .m .G! .m .r .S']
    for s_ in range(4):
        for i in range(8):
            q = (A, B_, A, B_)[s_][i % 2]; u = (s_ * 8 + i) * b; c.ost('orch', 'vcS', q, u, .5, 1, -3.5, {K: -16.0}, .25, dur=.16); c.ost('orch', 'vlaS', q, u, .5, 1, -5.5, {K: -16.0}, -.1, 1, dur=.16); c.ost('orch', 'cbS', '.S! . . . . . .S . . . .S . . .', u, .5, 1, -5.5, {K: -17.0}, .1)
            if s_ > 1: c.ost('orch', 'vlnS', q, u, .5, 1, -8.5, {K: -15.0}, -.3, 2 if s_ == 2 else 1, vel=.5, dur=.15)
        t = s_ * 56; (h1, l1), (h2, l2) = [(('S G', '.S'), ('r m', '.S')), (('m d', '.m'), ('r m d', '.d')), (("S' d", '.S'), ("m d S'", '.m')), (('G P N', '.P'), ("r m d", '.d'))][s_]
        for j, (h_, l_) in enumerate(((h1, l1), (h2, l2))): u = t + 28 * j; c.pad('orch', 'hn', h_, u, 26, -13.5, {K: -9}, -.3, vel=.75, a=.2, rel=.6); c.pad('orch', 'tbn', l_, u, 26, -12.5, {K: -11}, .35, vel=.8, a=.12, rel=.5); c.pad('orch', 'tuba', '.S', u, 26, -14.0, {K: -12}, .2, vel=.7, a=.12, rel=.5)
        c.swell('orch', 'tbn', l2 + ' .S', t + 49, 7, -8, {K: -10}, .3); c.swell('orch', 'vlnT', 'N d', t + 42, 14, -11, {K: -8}, -.3)
    th = "S:3 r:2 G:2 | m:3 P:4 | d:5 P:2 | m:3 G:2 r:2 | G:3 m:4 | P:3 m:2 G:2 | r:7 | S:7"; th2 = "d:3 N:2 S':2 | r':3 S':4 | N:3 d:4 | P:3 m:2 P:2 | d:3 P:2 m:2 | G:3 m:4 | r:7 | S:5 -:2"
    c.line('high', 'vln', th + '|' + th2, 0, -4.5, {K: -8}, -.2, octave=1, vel=.9, a=.06); c.line('high', 'hn', th + '|' + th2, 0, -3, {K: -9}, -.3, vel=.95, a=.05); c.line('high', 'tbn', th + '|' + th2, 0, -7, {K: -10}, .35, octave=-1, vel=.95, a=.05); c.lead('high', sarangi, th + '|' + th2, 0, -5.5, {K: -6}, .15, octave=1, grit=2)
    for j, ch in enumerate(['S G P', "m d S'", "r m d", 'S G P']): c.sing('high', ch, j * 28, 26, -10.5, {K: -7}, vel=.9, a=.12, rel=.6); c.sing('high', ch, j * 28, 26, -14.5, {K: -7}, octave=-1, vel=.9, a=.12, rel=.6)
    for i in range(16): c.drum('high', w, 'Tak! . Tak . . Tak . . Tak! . Tak? . Tak! . Tak Tak'.replace('Tak! . Tak . . Tak . . Tak!', 'Tak! . . Tak . . Tak!').replace('Tak! . Tak? . Tak! . Tak Tak', 'Tak! . Tak? . Tak! . Tak'), i * b, .5, 1, -8, {K: -13}, .15)
    c.hit('high', one(GONG + 'gong_fff.wav', .5, 1, 8), 0, -16, {K: -11}); cym(c, 'high', 0, 14, -10, {K: -11}); cym(c, 'high', 56, 14, -13, {K: -11}); c.shape('orch', [(0, -5.5), (8, -3), (15.9, 0), (16, -5), (24, -1), (31.9, 1.5), (32, -5.5)]); c.shape('drums', [(0, .5), (.5, -.5), (8, 0), (8.1, -3), (12, -2), (15.4, 1.5), (15.95, 1.5), (16, .5)]); c.shape('high', [(0, -3), (8, -1), (15.9, 2), (16, -3)]); c.render({'drums': 16, 'high': 16}, comp=(-18, 1.45), duck=3.5, stem_gain={'drums': 2., 'orch': 3.5, 'high': 3.}, eqs={'drums': [('hp', 38), ('ls', 85, -3), ('pk', 152, -2, 1.6), ('hs', 3500, 2.5)], 'high': [('pk', 480, -2.5, 1.1)]}); return c

def vritra_p2():
    c = Cue('vritra_p2', 'bhairav', .24, 7, 24, seed=62, space='sky', title='Vritra: jrimbhika, the yawn'); b = 7; w = warbank(); p = pakhawaj()
    # half time. The theme is the yawn: brass that opens from Sa to dha and sinks back
    for i in range(12):
        u = i * 14; c.drum('base', w, 'DUM! . . . . . . . . . . . Dum . DUM! . . . . . Dum . . . Dum . . Tak?', u, .5, 1, -3, {K: -11}); c.drum('base', p, ['Dha! . . . Din . . . Ta . . . . . Dhet! . . . Ti Ta Ka . Ta . Ge . Na .', 'Dha! . . . Din . . . Ta . Ti Ta . . Dhet! . . . Ti Ta Ka . Ta . Ge Ti Ge Na'][i % 2], u, .5, 1, -6, {K: -13}, -.12); c.drum('base', w, '. . . . . . . . . . . . . . Tak! . . . . . . . . . . . . .', u, .5, 1, -6, {K: -8}, .2)
    for j in range(2): c.hit('base', didg(12 * c.bar, which=(3, 8)[j]), j * 84, -4, {K: -9})
    for i, (lo, vc, hi) in enumerate([('.S', '.S .P', 'S G'), ('.S', '.r .d', 'r m'), ('.m', '.m .d', 'S m'), ('.S', '.S .P', 'G P'), ('.d', '.d S', 'r m'), ('.P', '.P .N', 'G P')]):
        u = i * 28; c.pad('base', 'cb', lo, u, 28, -8, {K: -11}, .1, octave=0 if lo == '.S' else -1, vel=.7, a=.5, rel=.8); c.pad('base', 'vcT', vc, u, 28, -9, {K: -10}, .3, vel=.65, a=.6, rel=.8); c.pad('base', 'vlaT', hi, u, 28, -11, {K: -9}, -.2, vel=.6, a=.6, rel=.8); c.pad('base', 'tuba', lo, u, 28, -9, {K: -11}, .2, octave=0, vel=.7, a=.4, rel=.8); c.sing('base', vc, u, 27, -7, {K: -5}, octave=0, vel=.7, a=.8, rel=1.2)
        for e in range(2): c.ost('base', 'vcS', '.S! . .r . .S . .G! . .r . .S . .N .' if i % 2 == 0 else '.S! . .r . .S . .m! . .G . .r . .S .', u + e * 14, 1, 1, -8, {K: -12}, .25)
    y = "S:4 r:3 G:3 m:4 | d:14 | P:6 m:4 G:4 | r~:10 S:4 | G:4 m:3 P:3 d:4 | N:10 d:4"; 
    c.line('high', 'hn', y, 0, -2.5, {K: -7}, -.3, vel=.95, a=.15, rel=.5); c.line('high', 'tbn', y, 0, -6, {K: -8}, .35, octave=-1, vel=.9, a=.15, rel=.5); c.line('high', 'vln', y, 0, -5.5, {K: -7}, -.2, octave=1, vel=.85, a=.15, rel=.5); c.lead('high', voice, y, 0, -4.5, {K: -3}, 0, octave=1, n_sing=3, vowels=('aa', 'oh'))
    for j, ch in enumerate(["S G P", "r m d", "m d S'", "S G P", "m d S'", "G P N"]): c.sing('high', ch, j * 14, 13.4, -10.5, {K: -6}, vel=.9, a=.2, rel=.8)
    for i in range(6): c.drum('high', w, '. . . . . . . . . . . . . . DUM! . . . Tak . Tak . Tak! . Tak Tak Tak! Tak', i * 14, .5, 1, -6, {K: -11}, .1)
    for t in (0, 42): cym(c, 'high', t, 12, -10, {K: -10}); c.hit('high', one(GONG + 'gong_f.wav', .42, 1, 11), t, -13, {K: -9})
    c.shape('base', [(0, -1.5), (5.9, 0), (6, -2), (11.9, 1), (12, -3), (18, -1), (23.9, 1.5), (24, -1.5)]); c.shape('high', [(0, -2), (6, 0), (11.9, 1), (12, -2)]); c.render({'high': 12}, comp=(-18, 1.5), eqs={'base': [('pk', 50, -13, .9)], 'high': [('pk', 50, -6, 1), ('pk', 490, -3, 1.1)]}); return c

def vritra_p3():
    c = Cue('vritra_p3', 'bhairav', .18, 7, 32, seed=63, space='sky', title='Vritra: sandhya, the hour that is neither'); b = 7; w = warbank(True); p = pakhawaj(tight=True); sh = shakers()
    for i in range(14): c.drum('drums', p, VP[(1, 2, 1, 3)[i % 4]], i * b, .5, 1, -2.0, {K: -18}, -.12)
    c.drum('drums', p, 'Ti! Ta Ka Ta Ge Ti Ge Na Dha! . ' * 3, 14 * b - 1, .5, 1, -2.0, {K: -18}, -.12)
    for i in range(16): c.drum('drums', w, wpat(i, 16, ['DUM! . . Dum . . DUM . . . DUM . . .', 'DUM! . . Dum . . DUM . . Dum DUM . Tak! Tak!']), i * b, .5, 1, -5.5, {K: -15}); c.drum('drums', w, 'Tik! . Tik Tik? Tik . Tik! . Tik Tik? Tik! . Tik Tik', i * b, .5, 1, -14, {K: -15}, .3); c.drum('drums', sh, 'Gh . Gh? . Gh . Gh . Gh? . Gh . Gh .', i * b, .5, 1, -16, {K: -14}, -.35)
    # seven swaras climb, two eighths each in the bass, rolled in the strings. The eighth step, S', never comes
    up = ['.S! .S .r .r .G .G .m! .m .P .P .d! .d .N .N', 'S! .S r .r G .G m! .m P .P d! .d N .N']; dn = ['S! .N .d .P .m .G .r! .S .r .G .m! .P .d .N', "S! N d P m G r! S r G m! P d N"]
    for s_ in range(4):
        for i in range(8):
            u = (s_ * 8 + i) * b; q = up if (i % 4) < 3 else dn; c.ost('orch', 'vcS', q[0], u, .5, 1, -3.5, {K: -16.0}, .25, dur=.16); c.ost('orch', 'vlaS', q[1], u, .5, 1, -5.5, {K: -16.0}, -.1, dur=.16); c.ost('orch', 'cbS', '.S! . . . . . .S! . . . .S . . .', u, .5, 1, -5.5, {K: -17.0}, .1)
            if s_ > 0: c.ost('orch', 'vlnS', q[1], u, .5, 1, -7.5, {K: -15.0}, -.3, 1, vel=.6, dur=.15)
        for j, (h_, l_) in enumerate([(('S G P', '.S'), ('r m d', '.r')), (("m d S'", '.m'), ("r m d", '.d')), (("G P N", '.P'), ("d S' G'", '.S')), (("m d r'", '.d'), ("G P N", '.P'))][s_]):
            u = s_ * 56 + 28 * j; c.pad('orch', 'hn', h_, u, 27, -14.0, {K: -8}, -.3, vel=.85, a=.12, rel=.5); c.pad('orch', 'tbn', l_ + ' .S', u, 27, -13.0, {K: -10}, .35, vel=.85, a=.1, rel=.5); c.pad('orch', 'tuba', '.S', u, 27, -14.0, {K: -12}, .2, vel=.8, a=.1, rel=.5)
        c.swell('orch', 'vlnT', 'P N', s_ * 56 + 42, 14, -9, {K: -8}, -.3, octave=1); c.swell('orch', 'hn', 'd N', s_ * 56 + 49, 7, -9, {K: -8}, -.2)
    th = "S:3 r:2 G:2 | m:3 P:2 d:2 | N:10 d:4 | P:3 d:4 | m:3 G:2 m:2 | r:10 S:4 | G:3 m:2 P:2 | d:3 P:2 d:2 | N:3 d:2 N:2 | r':10 N:4 | d:3 N:4 | P:3 d:2 N:2 | G':7 | r':3 N:4 | d:3 P:2 d:2 | N:14 | S:3 r:2 G:2 | m:3 P:2 d:2 | N:7 | r':3 N:4 | G':7 | r':3 N:2 d:2 | N:14 | r:3 G:2 m:2 | P:3 d:4 | N:14"
    c.line('high', 'hn', th, 0, -3, {K: -8}, -.3, vel=.95, a=.05); c.line('high', 'vln', th, 0, -3.5, {K: -7}, -.2, octave=1, vel=.9, a=.08); c.line('high', 'vla', th, 0, -8, {K: -8}, .1, vel=.9, a=.08); c.line('high', 'tbn', th, 0, -7.5, {K: -10}, .35, octave=-1, vel=.95, a=.05); c.lead('high', shehnai, th, 0, -7.5, {K: -6}, .12, octave=1); c.lead('high', voice, th, 0, -9.5, {K: -4}, 0, octave=0, n_sing=4)
    for j, ch in enumerate(["S G P", "G P N", "m d S'", 'r m d', "G P N", "m d r'", "d S' G'", "G P N"]): c.sing('high', ch, j * 28, 27, -9.5, {K: -6}, vel=.95, a=.1, rel=.6); c.sing('high', ch, j * 28, 27, -13.5, {K: -6}, octave=-1, vel=.95, a=.1, rel=.6)
    for i in range(32): c.drum('high', w, ['Tak! . Tak Tak . Tak Tak! . Tak . Tak! . Tak Tak', 'Tak! . Tak Tak . Tak Tak! . Tak Tak Tak! Tak Tak! Tak!'][i % 4 == 3], i * b, .5, 1, -9, {K: -13}, .15)
    for t in (0, 112): c.hit('high', one(GONG + 'gong_fff.wav', .5, 1, 8), t, -15, {K: -11}); c.hit('high', bell(SA * 2, 7, 4), t, -14, {K: -8}, .3)
    for t in (0, 56, 112, 168): cym(c, 'high', t, 14, -10, {K: -11})
    c.shape('orch', [(0, -4), (8, -3), (15.9, -.5), (16, -3.5), (24, 0), (31.9, 3), (32, -4)]); c.shape('drums', [(0, .5), (.5, -.5), (8, 0), (8.1, -3), (12, -2), (15.4, 1.5), (15.95, 1.5), (16, .5)]); c.shape('high', [(0, -3), (16, -1), (31.9, 2), (32, -3)]); c.render({'drums': 16}, comp=(-18, 1.45), duck=3.5, stem_gain={'drums': 2., 'orch': 5.5, 'high': 1.}, eqs={'drums': [('hp', 38), ('ls', 85, -3), ('pk', 152, -2, 1.6), ('hs', 3500, 2.5)], 'high': [('pk', 480, -2.5, 1.1)]}); return c
CUES = dict(ch4_climb=ch4_climb, vritra_p1=vritra_p1, vritra_p2=vritra_p2, vritra_p3=vritra_p3)
