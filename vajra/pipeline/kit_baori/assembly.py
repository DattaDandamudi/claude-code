#!/usr/bin/env python3
"""Exact placement of every kit_baori module: the stepwell (Chapter 2) and the summit ring (Chapter 4). Writes assembly.json.
World coordinates, metres, y up, north = -z. rotY is a rotation about +Y; every module faces +z at rotY 0.  python3 assembly.py"""
import json, math, os
B = dict(x=0, z=-185, half=30, tiers=6, drop=4, inset=2.5, floor=15); S = dict(x=0, z=-560, y=60, inner=14, outer=32, mouthR=36)
PI = math.pi; SIDES = dict(north=0., west=PI / 2, south=PI, east=-PI / 2)
F, P, H = ('tier_flight', 10.), ('tier_plain', 5.), ('tier_plain_half', 2.5)
ROWS = [[H, F, F, F, F, F, H], [P, F, F, F, F, P], [H, P, F, F, F, P, H], [F, F, F, F], [H, F, F, F, H], [P, F, F, P]]   # flights of one tier sit over the gaps of the next: the diamonds
WING = [None, [H, F], [F], [P, H], [P], [H]]                                                    # north side, from the pavilion flank (12.5 m) out to the corner
TINT = [[1, 1, 1], [.97, .97, .95], [.90, .91, .88], [.80, .83, .78], [.66, .71, .62], [.52, .58, .47]]  # dry rim to algae-dark bottom
def rot(x, z, t): c, s = math.cos(t), math.sin(t); return x * c + z * s, -x * s + z * c
def r(v, n=4): return round(v, n) + 0.
def baori():
    out = []
    def put(piece, x, y, z, t, tint=None, grp=None):
        X, Z = rot(x, z, t); d = dict(piece=piece, pos=[r(B['x'] + X), r(y), r(B['z'] + Z)], rotY=r(t, 6), group=grp)
        if tint: d['tint'] = tint
        out.append(d)
    for i in range(B['tiers']):
        y = -B['drop'] * (i + 1); d = B['half'] - B['inset'] * (i + .5); half = d - 1.25; wet = '_wet' if i >= 4 else ''
        for side, t in SIDES.items():
            put('tier_corner' + wet, -d, y, -d, t, TINT[i], f'tier{i}')                          # the corner at the module's own left/back, i.e. NW for north, SW west, SE south, NE east
            if side == 'north' and i > 0:
                for s in (-1, 1):
                    x = 12.5
                    for n, w in WING[i]: put(n + wet, s * (x + w / 2), y, -d, t, TINT[i], f'tier{i}'); x += w
                    assert abs(x - half) < 1e-6
            else:
                x = -half
                for n, w in ROWS[i]: put(n + wet, x + w / 2, y, -d, t, TINT[i], f'tier{i}'); x += w
                assert abs(x - half) < 1e-6
    put('pavilion', 0, -24, -18.5, 0, None, 'pavilion'); put('pavilion_back', 0, -24, -18.5, 0, None, 'pavilion'); put('baori_floor', 0, -24, 0, 0, None, 'floor')
    for t in SIDES.values():
        for k in range(3): put('pool_edge_5', -7.1 + 2.5 + 5 * k, -24, -7.5, t, [.62, .68, .58], 'pool')   # pinwheel: three 5 m kerbs run 0.8 m past one corner each
    for side, t in SIDES.items():
        for k in range(12): put('rim_edge_5', -27.5 + 5 * k, 0, -31.25, t, None, 'rim')
        put('rim_edge_corner', -31.25, 0, -31.25, t, None, 'rim')
        for k in range(13):
            if side in ('north', 'south') and 5 <= k <= 7: continue                              # 15 m gates on the axis
            put('rim_wall_5', -30 + 5 * k, 0, -32.8, t, None, 'rim')
        put('lamp_pillar', -32.8, 0, -32.8, t, None, 'rim'); put('chhatri', -35.6, 0, -35.6, t, None, 'rim')
    for s in (-1, 1):
        put('lamp_pillar', s * 8.1, 0, -32.8, 0, None, 'rim'); put('lamp_pillar', s * 8.1, 0, -32.8, PI, None, 'rim'); put('lamp_pillar', s * 10.4, -24, -10.4, 0, None, 'arena'); put('lamp_pillar', s * 10.4, -24, 10.4, 0, None, 'arena')
    for t in (PI / 2, -PI / 2):
        for s in (-1, 1): put('pool_spout', s * 12.5, -24, -15.62, t, [.62, .68, .58], 'pool')                  # in the recess of the end tier_plain
    return out
def summit():
    out = [dict(piece='ring_segment', pos=[S['x'], S['y'] - .71, S['z']], rotY=r(i * PI / 8, 6), group='ring') for i in range(16)]
    out.append(dict(piece='ring_center', pos=[S['x'], S['y'] - .71, S['z']], rotY=0, group='ring'))
    for i in range(7):
        a = -PI / 2 + (i - 3) * (PI * 1.55 / 6); x, z = math.cos(a), math.sin(a)
        out.append(dict(piece='river_mouth', pos=[r(S['x'] + x * S['mouthR']), S['y'], r(S['z'] + z * S['mouthR'])], rotY=r(math.atan2(-x, -z), 6), group='mouths'))
    return out
if __name__ == '__main__':
    here = os.path.dirname(os.path.abspath(__file__))
    json.dump(dict(note='pos = world metres, rotY radians about +Y, tint multiplies albedo; the fields go straight into G.world.place("kit_baori/" + piece, {pos, rotY, tint}). See assembly.py for the rule behind the numbers.',
        rule=dict(side='north 0, west +PI/2, south PI, east -PI/2; world = (0,0,-185) + R(side) * (x, y, -d)', tier='i = 0..5 spans y -4i to -4(i+1); d = 30 - 2.5(i + .5), y = -4(i + 1)', corner='tier_corner at local (-d, y, -d), one per side', rows_left_to_right=['H FFFFF H', 'P FFFF P', 'H P FFF P H', 'FFFF', 'H FFF H', 'P FF P'], letters='H tier_plain_half 2.5 m, P tier_plain 5 m, F tier_flight 10 m; tiers 4 and 5 take the _wet variants', north='tiers 1-5 leave the middle 25 m to pavilion + pavilion_back (one shared pos)', ring='ring_segment and ring_center share the ring centre as pivot; 16 segments, rotY i * PI / 8, top at pivot + 0.8; pivot is SUMMIT.y - 0.71 so that the deepest groove stays above the terrain', wind_stair='next module = previous + R * (0, 3, -5.4)'),
        baori=baori(), summit=summit()), open(here + '/assembly.json', 'w'), separators=(',', ':'))
    from collections import Counter
    for k in ('baori', 'summit'): c = Counter(o['piece'] for o in globals()[k]()); print(k, sum(c.values()), dict(c))
