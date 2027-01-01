"""Title, Naimisha and the stepwell: dusk ragas (Marwa, Puriya), a land without rain.
The seven-note river theme '.N r G | M G | r S' (3+2+2, one note for each river) is stated here and always falls back to Sa. It only rises in `release`."""
from score import *
H, W, K, F, RM = 'hall', 'well', 'sky', 'forge', 'room'
GONG = 'VCSL/Idiophones/Struck Idiophones/Gong 1/'; CYM = 'VCSL/Idiophones/Struck Idiophones/Suspended Cymbal 1/'; GIANT = 'VSCO-2-CE/VSCO 1 Percussion/drums/other/ethnic/giant/'; BD = 'VSCO-2-CE/VSCO 1 Percussion/drums/bass/'
def warbank(tight=False):
    """dundubhi with real skins on top. tight: short tails for 7/8 at speed"""
    d = dundubhi(tight=tight); b = [np.stack([x, x]) for x in d]; m = [one(f, .62, .34) for f in find(GIANT + 'mallet/*ff*')]; bd = [one(f, .9, .3, .7 if tight else 2.5, .4) for f in find(BD + 'bdrum_ff*')]
    pad = lambda *a: sum(np.c_[q, np.zeros((2, max(x.shape[1] for x in a) - q.shape[1]))] for q in a)
    st_ = [one(f, .8, .34) for f in find(GIANT + 'sticks/*ff*')] + [one(f, .8, .34) for f in find(GIANT + 'sticks/*hit_f_*')]; h = [one(f, .9, .3) for f in find(GIANT + 'hand/*_f*')]
    return dict(DUM=[pad(x, m[i % len(m)], bd[i % len(bd)]) for i, x in enumerate(b)], Dum=[pad(x * .6, m[i % len(m)] * .6) for i, x in enumerate(b)], Tak=st_, Tok=h, Don=[np.stack([x, x]) * .8 for x in dhol()['dum']], Tik=[np.stack([x, x]) * .8 for x in dhol()['tak']])
def shakers(): return dict(Gh=[np.stack([ghungroo(.35, i), ghungroo(.35, i + 50)]) for i in range(5)], Ch=[chime(2630 * 2 ** (i / 1200), 1.5, i) for i in (0, 4, 9)])
def cym(s, k, at, dur, g, sends=None):
    """suspended cymbal swell into a downbeat, built from a CC0 hit played backwards and a soft roll of hits"""
    x = one(find(CYM + '*')[0]); n = int(dur * s.m * SR); y = x[:, :n][:, ::-1].copy(); y *= (np.arange(y.shape[1]) / y.shape[1]) ** 2.2; s.hit(k, y, at - y.shape[1] / SR / s.m, g, sends)
def wpat(i, n, pats):
    """the drums breathe: a hole at the end of every eight bars, and room for the tihai"""
    return 'DUM! . . . . . . . . . . . . .' if i >= n - 2 else 'DUM! . . . . . Tak! . . . Tak! Tak Tak! Tak' if i % 8 == 7 else pats[i % len(pats)]
TIVRA = 'Dha! . Din . Ta . Ti Ta Ka! Ta Ge Ti Ge Na'
RUPAK = 'Tin . Tin . Na . Dhin! . Na Te Dhin! . Na .'

def title():
    c = Cue('title', 'puriya', .8, 7, 16, seed=11, title='The river theme, in drought'); k = 'full'; b = 7
    c.drone(k, '.N', -9.5, {H: -15}, 16)
    c.hit(k, conch(2 * SA, 5.2, .8, 1), 0, -11, {K: -4}, -.3); c.hit(k, conch(2 * SA * .9985, 4.6, .7, 2), 1.4, -15, {K: -3}, .45)
    c.hit(k, one(GONG + 'gong_2_f.wav', .47, 1, 12), 0, -19, {H: -9})
    for i in range(16): c.pad(k, 'cb', '.S' if i not in (6, 10) else '.M .G'.split()[i == 6], i * b, b, -9 if 7 < i < 13 else -12, {H: -12}, .2, vel=.5)
    # 1-4: the plain at dusk, a lone veena
    c.pad(k, 'vc', '.S .N', 0, 14, -15, pan=.25, vel=.35, a=2.5); c.pad(k, 'vla', 'G', 7, 7, -17, pan=.1, vel=.3, a=2)
    c.lead(k, veena, '-:3 .N:1 r:1 G:2 | M:1 (M)G:3 -:3 | .N:1 r:1 (M)G:2 M:1 G/:2 | .N:1 r:1.5 S:3 -:1.5', 0, -1, {H: -10}, -.18)
    c.pad(k, 'vc', '.S G', 14, 7, -14, pan=.25, vel=.4); c.pad(k, 'vc', '.N r', 21, 3, -14, pan=.25, vel=.4); c.pad(k, 'vc', '.S G', 24, 4, -14, pan=.25, vel=.4)
    # 5-8: sarangi states the theme
    c.lead(k, sarangi, '.N r G | M G | (S)r S || .N:2 .D:1 | .N:1 r/:1 | S:2 || G M D | N:1.5 D:.5 | M:1 G/:1 || M:1 G:1 r:1 | G:.5 r:.5 .N:1 | (r)S:2', 28, -2.5, {H: -8}, .1)
    for i, (v, ce) in enumerate([('S G', '.D'), ('.N r', '.N'), ('G D', '.M'), ('r .N', '.D')]):
        c.pad(k, 'vla', v, 28 + i * b, b, -13, {H: -10}, .12, vel=.45); c.pad(k, 'vc', ce, 28 + i * b, b, -12, {H: -11}, .25, vel=.5); c.pad(k, 'hn', 'S' if i % 2 == 0 else '.N', 28 + i * b + 3, 4, -19, {H: -6}, -.3, vel=.3, a=1.2)
    w = warbank(); sh = shakers()
    for i in range(4, 8): c.drum(k, w, 'Dum . . . . . Tok? . . Tok? Dum? . . .', i * b, .5, 1, -13 + i * .5, {H: -8})
    c.swell(k, 'vlnT', "S' N", 52, 4, -14, {H: -8}, -.25); cym(c, k, 56, 5, -10, {H: -8})
    # 9-12: everyone
    th = "G M D | N S' | N D || N:1.5 D:.5 M:1 | G:2 | M:1 D:1 || N r' G' | r':1 N:1 | D:1 M:1 || G:2 M:.5 G:.5 | r:2 | S:2"
    c.line(k, 'vln', th, 56, -4.5, {H: -7}, -.22, vel=.8); c.line(k, 'vln', th, 56, -8, {H: -7}, -.3, octave=1, vel=.7); c.line(k, 'vla', th, 56, -7.5, {H: -8}, .12, vel=.8); c.lead(k, voice, th, 56, -9.5, {H: -5}, 0., octave=0, n_sing=4, hist=False); c.lead(k, sarangi, th, 56, -9, {H: -8}, .2, hist=False)
    for i, (hn, tr, ch) in enumerate([('S G', '.S', "S G S'"), ('.D r', '.D', 'D r G'), ('.N G', '.M', "G N G'"), ('.N r', '.S', 'S G')]):
        t = 56 + i * b; u = (-3, -1.2, 1, -.5)[i]; c.pad(k, 'hn', hn, t, b, -10 + u, {H: -7}, -.3, vel=.6, a=.3); c.pad(k, 'tbn', tr, t, b, -11.5 + u, {H: -8}, .35, vel=.55, a=.3); c.pad(k, 'tuba', '.S', t, b, -12, {H: -9}, .2, vel=.5, a=.3); c.sing(k, ch, t, b, -6 + u, {H: -6}, vel=.75)
        c.pad(k, 'vc', '.S ' + tr, t, b, -9, {H: -10}, .3, vel=.7); c.drum(k, w, 'DUM! . . . Dum . Dum . . Tok DUM . Dum Dum', t, .5, 1, -10.5 + u, {H: -8}); c.drum(k, sh, '. . . . . . Gh . . . Gh . . .', t, .5, 1, -17, {H: -10}, .3)
    c.hit(k, one(GONG + 'gong_f.wav', .54, 1, 12), 56, -15, {H: -10}); c.hit(k, bell(SA * 2, 8, 3), 77, -13, {K: -6}, .3)
    # 13-16: a flute, and no answer
    c.lead(k, bansuri, '-:1 G:2 | M:1 D:1 | M:.5 G:1.5 || (M)G:2 r:1 | .N:1 r:1 | S:2 || .N:1 r:1 G:2 M:.5 G:.5 r:2 || (.N)S:4 -:3', 84, -4.5, {H: -7}, -.1)
    for i, (v, ce) in enumerate([('G D', '.S'), ('G r', '.N'), ('r .N', '.D'), ('G', '.S')]): c.pad(k, 'vla', v, 84 + i * b, b, -15.5, {H: -9}, .12, vel=.35); c.pad(k, 'vc', ce, 84 + i * b, b, -14, {H: -10}, .25, vel=.4)
    c.sing(k, 'S G', 84, 14, -13, {H: -4}, vel=.4, kind='ooh'); c.shape(k, [(0, 1.5), (4, 2), (7.6, 1), (7.95, 0), (8, -4), (11, -2), (12, -2), (12.3, 2), (16, 1.5)]); c.render(comp=(-20, 1.5)); return c

def ch1_explore():
    c = Cue('ch1_explore', 'marwa', .8, 7, 10, seed=21, title='Naimisha, the ashram at dusk'); b = 7
    # bed (5 bars): tanpura with Dha as its first string, as Marwa asks, and low strings that never settle on Sa
    c.drone('bed', '.D', -7, {H: -13}, 7, first2='.N', span=5 * c.bar)
    for i, (lo, hi) in enumerate([('.S', 'r'), ('.D', 'G'), ('.N', 'r'), ('.D', 'M'), ('.S', 'r')]):
        c.pad('bed', 'vc', lo, i * b, b, -9, {H: -8}, .25, vel=.4, a=1.6, rel=2); c.pad('bed', 'vla', hi, i * b + 1, b - 1, -14, {H: -7}, -.2, vel=.3, a=2.2, rel=2); c.pad('bed', 'cb', '.S' if i % 2 == 0 else '.D', i * b, b, -12, {H: -10}, .1, vel=.4, a=1.5, rel=2)
    c.sing('bed', '.D r', 14, 9, -15, {H: -4}, vel=.3, kind='ooh', a=2, rel=3)
    # lead: bansuri asks, veena answers. Re and Dha carry the tune, Sa is mostly avoided
    c.lead('lead', bansuri, rub=.03, text='.D:1.5 .N:.5 (G)r:4 -:1 | .N:.5 r:.5 G:1 M:1 (M)G:1 r:2 -:1 | -:7 | G:.5 M:.5 D:2.5 M:.5 G:.5 r:2.5 | .N:1 .D:1 r:1 S:3 -:1', at=0, g=-2, sends={H: -7}, pan=-.12)
    c.lead('lead', bansuri, rub=.03, text='D:1 N:.5 (N)D:3 M:.5 G:1 -:1 | M:.5 D:.5 N:.5 r\':1.5 N:.5 D:2 M:.5 G:1 | (M)G:.5 r:3 -:3.5 | -:7 | .D:.5 .N:.5 r:1 G:.5 r:.5 .N:1 (r)S:2.5 -:.5', at=35, g=-2, sends={H: -7}, pan=-.12)
    c.lead('lead', veena, rub=.02, text='-:1 r:1 G:1 M:1 D/:3 | M:.5 G:.5 r:2 -:4', at=14, g=1, sends={H: -9}, pan=.25); c.lead('lead', veena, rub=.02, text='-:5 .D:1 .N:1 | r:2 G:.5 M:.5 (D)M:1 G:1 r:2 | -:1 .D:1 .N:.5 r:.5 S:2 -:2', at=49, g=0.5, sends={H: -9}, pan=.25)
    c.lead('lead', sarangi, rub=.03, text='-:2 D:2 M:1 G/:2 | r:4 -:3', at=14, g=-7, sends={H: -3}, pan=.1, octave=-1)
    for t in (14, 26.5, 69): c.chikari('lead', t, -15, .3, {H: -8})
    # pulse (5 bars): Rupak on a soft tabla, a far drum, anklets
    t = tabla(); w = warbank(); sh = shakers()
    for i, pt in enumerate(['Tin . Tin . Na Te? Dhin . Na . Dhin . Na Te?', 'Tin . Tin Na? Na . Dhin . Na . Dhin . Na Na?', 'Tin . Tin . Na Te? Dhin . Na Ti? Dhin . Na Te?', 'Tin . Tin Na? Na . Dhin . Dhin? Na Dhin . Na .', 'Tin . Tin . Na . Dhin Te? Na Te? Dhin Na? Ti? Te?']): c.drum('pulse', t, pt, i * b, .5, 1, -4, {H: -9}, -.15, .006)
    c.drum('pulse', w, 'Dum . . . . . Tok? . . . Dum? . . .', 0, .5, 5, -9, {H: -6}); c.drum('pulse', sh, 'Gh? . . . Gh? . Gh . . . Gh . . .', 0, .5, 5, -14, {H: -8}, .35); c.drum('pulse', sh, '. . . . . . Ch . . . . . . .', 0, .5, 5, -22, {H: -8}, -.4)
    c.render({'bed': 5, 'pulse': 5}, stem_gain={'bed': -2}); return c
def ch1_combat():
    c = Cue('ch1_combat', 'marwa', .2, 7, 32, seed=22, space='hall', title='Husks in the ashes'); b = 7; w = warbank(True); p = pakhawaj(tight=True); sh = shakers()
    P = ['Dha! . Din . Ta . Ti Ta Ka! Ta Ge Ti Ge Na', 'Dha! . Ti Ta Dha . Ti Ta Ka! Ta Ge Ti Ge Na', 'Dha! Ge Ti Ta Ge Ti Ta! Ti Ka Ta! Ge Ti Ge Na', 'Dha! . Din . Ta . Dhet! . Dhet! . Ge Ti Ge Na']
    for i in range(14): c.drum('drums', p, P[(0, 1, 0, 2, 0, 1, 3, 2)[i % 8]], i * b, .5, 1, -1.0, {H: -13}, -.12)
    c.drum('drums', p, 'Ti! Ta Ka Ta Ge Ti Ge Na Dha! . ' * 3 , 14 * b - 1, .5, 1, -1.0, {H: -13}, -.12)          # tihai: three times, the last Dha is sam
    for i in range(16): c.drum('drums', w, wpat(i, 16, ['DUM! . . . . . Dum . . . Dum . . .', 'DUM! . . Dum . . Dum . . . Dum . Tak? Tak']), i * b, .5, 1, -7.5, {H: -11}); c.drum('drums', w, '. . Tik? . Tik? . Tik! . Tik? . Tik! . Tik? Tik?', i * b, .5, 1, -14, {H: -11}, .3); c.drum('drums', sh, 'Gh . Gh? . Gh? . Gh . Gh? . Gh . Gh? .', i * b, .5, 1, -17, {H: -12}, -.4)
    c.ost('drums', 'cbS', '.S! . . . . . .S . . . .S . . .', 0, .5, 16, -9, {H: -12}, .2)
    # orchestra: the ostinato leans on komal re; brass climbs re Ga tivra-Ma Dha
    A = ['.S! .S r .S .S r .S! .S r .S G! .S r .S', '.S! .S r .S .S r .S! .S G .S M! .S G r']; B_ = ['.D! .D r .D .D r .D! .D r .D G! .D r .D', '.N! .N r .N .N r .N! .N G .N M! G r .N']
    for s_ in range(4):
        q = (A, A, B_, A)[s_]
        for i in range(8): c.ost('orch', 'vcS', q[i % 2], (s_ * 8 + i) * b, .5, 1, -4.0, {H: -14.0}, .25); c.ost('orch', 'vlaS', q[i % 2], (s_ * 8 + i) * b, .5, 1, -5.0, {H: -14.0}, -.05, 0); 
        if s_ > 0: 
            for i in range(8): c.ost('orch', 'vlnS', q[i % 2], (s_ * 8 + i) * b, .5, 1, -7.0, {H: -13.0}, -.3, 1, vel=.55)
    for s_, seq in enumerate([[('r', '.D'), ('G', '.D')], [('r', '.S'), ('M', '.D')], [('G', '.N'), ('D', '.D')], [('M', '.D'), ('r', '.S')]]):
        for j, (h_, l_) in enumerate(seq): t = (s_ * 8 + j * 4) * b; c.pad('orch', 'hn', h_, t, 21, -12.0, {H: -7}, -.3, vel=.7, a=.25, rel=.5); c.pad('orch', 'tbn', l_, t, 21, -13.0, {H: -8}, .35, vel=.7, a=.2, rel=.5); c.pad('orch', 'tuba', '.S', t, 21, -15.0, {H: -9}, .2, vel=.6, a=.2, rel=.5); c.swell('orch', 'tbn', l_ + ' ' + h_, t + 21, 7, -10, {H: -8}, .3)
    # high intensity (16 bars): shehnai and horns cry the theme over sarod runs; choir on re
    th = ".N:3 r:2 G:2 | M:3 G:4 | r:5 S:2 | .N:3 .D:4 | G:3 M:2 D:2 | N:3 D:4 | M:3 G:2 r:2 | (G)r:7"
    c.lead('high', shehnai, th + ' ' + "D:3 N:2 r':2 | N:3 D:4 | M:2 D:2 M:1 G:2 | r:7 | G:3 M:2 D:2 | M:3 G:4 | r:3 G:2 r:2 | S:5 -:2", 0, -2.5, {H: -8}, .12, octave=1); c.line('high', 'vln', th + ' ' + "D:3 N:2 r':2 | N:3 D:4 | M:2 D:2 M:1 G:2 | r:7 | G:3 M:2 D:2 | M:3 G:4 | r:3 G:2 r:2 | S:7", 0, -4, {H: -8}, -.2, octave=1, vel=.9, a=.06); c.line('high', 'hn', th, 0, -3.5, {H: -7}, -.3, vel=.9, a=.06); c.line('high', 'hn', "D:3 N:2 r':2 | N:3 D:4 | M:2 D:2 M:1 G:2 | r:7 | G:3 M:2 D:2 | M:3 G:4 | r:3 G:2 r:2 | S:7", 56, -3.5, {H: -7}, -.3, vel=.9, a=.06)
    run = '.D:.5 .N:.5 r:.5 G:.5 r:.5 .N:.5 r:.5 G:.5 M:.5 G:.5 r:.5 G:.5 r:.5 .N:.5'; run2 = 'G:.5 M:.5 D:.5 M:.5 G:.5 r:.5 G:.5 M:.5 D:.5 N:.5 D:.5 M:.5 G:.5 r:.5'
    for i in range(0, 16, 2): c.lead('high', sarod, run if i % 4 == 0 else run2, (i + 1) * b, -10, {H: -12}, .3, tail=.8)
    for j, ch in enumerate(['S r', 'D. r'.replace('D.', '.D'), 'G M', 'r D']): c.sing('high', ch, j * 28, 26, -11.5, {H: -6}, vel=.85, a=.15, rel=.6)
    for i in range(16): c.drum('high', w, 'Tak! . . Tak . . Tak! . Tak? . Tak! . Tak Tak', i * b, .5, 1, -8, {H: -10}, .15); 
    c.hit('high', one(GONG + 'gong_fff.wav', .6, 1, 8), 0, -17, {H: -10}); cym(c, 'high', 0, 12, -10, {H: -8}); cym(c, 'high', 56, 12, -12, {H: -8})
    c.shape('orch', [(0, -4.5), (4, -4), (8, -2), (15.9, .5), (16, -5), (20, -4), (24, -.5), (31.9, 1.5), (32, -4.5)]); c.shape('drums', [(0, .5), (.5, -.5), (8, 0), (8.1, -3), (12, -2), (15.4, 1.5), (15.95, 1.5), (16, .5)]); c.shape('high', [(0, -3), (8, -1), (15.9, 2), (16, -3)]); c.render({'drums': 16, 'high': 16}, comp=(-18, 1.45), duck=3.5, stem_gain={'drums': 2., 'orch': 2.5, 'high': 5.5}, eqs={'drums': [('hp', 38), ('ls', 85, -3), ('pk', 152, -2, 1.6), ('hs', 3500, 2.5)], 'high': [('pk', 480, -2.5, 1.1)]}); return c
